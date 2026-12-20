import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { IssueExperimentalLab } from "../../../models/IssueExperimentalLabs.js";
import { AppError } from "../../../utils/common/errors.js";
import { LAB_LIMITS } from "./weightContract.js";

const LEASE_MS = 60_000;
const bsonSize = (value) => mongoose.mongo.BSON.calculateObjectSize(value);
const full = () => new AppError("Experimental lab capacity has been reached.", {
  statusCode: 429, code: "LAB_CAPACITY_REACHED",
});
const keyFor = (base) => ({ issue: base.issueId, baseAttempt: base.token.executionAttemptId });

export function baseEntry(base) {
  return { ...base.vector, weights: base.baseWeights, ...base.baseOutcome };
}

export async function initializeLab(base) {
  const key = keyFor(base);
  const fields = { ...key, baseStageResult: base.token.stageResultId, snapshotHash: base.token.snapshotHash,
    contract: "topsisNumericWeightsV1", status: "unavailable", reason: "precompute_incomplete",
    entries: [baseEntry(base)], claims: [], revision: 0 };
  if (bsonSize(fields) + 1024 > LAB_LIMITS.bsonBytes) throw full();
  try {
    await IssueExperimentalLab.updateOne(key, { $setOnInsert: fields }, { upsert: true, setDefaultsOnInsert: true });
  } catch (error) {
    if (error?.code !== 11000) throw error;
  }
  return readLab(base);
}

export async function readLab(base) {
  const lab = await IssueExperimentalLab.findOne(keyFor(base)).lean();
  if (lab && (lab.snapshotHash !== base.token.snapshotHash
    || String(lab.baseStageResult) !== base.token.stageResultId)) {
    throw new AppError("The lab base has changed.", { statusCode: 409, code: "LAB_BASE_STALE" });
  }
  return lab;
}

// Compare-and-swap only touches the lab document. No issue lifecycle lock is held.
async function mutate(base, change) {
  for (let retry = 0; retry < 40; retry++) {
    const lab = await readLab(base);
    if (!lab) throw new AppError("Experimental lab is unavailable.", { statusCode: 503, code: "LAB_UNAVAILABLE" });
    lab.claims = lab.claims.filter((c) => c.expiresAt > Date.now());
    const result = change(lab);
    const update = await IssueExperimentalLab.updateOne(
      { _id: lab._id, revision: lab.revision },
      { $set: { entries: lab.entries, claims: lab.claims, status: lab.status, reason: lab.reason },
        $inc: { revision: 1 } }
    );
    if (update.modifiedCount === 1) return result;
  }
  throw new AppError("Experimental lab is busy. Retry later.", { statusCode: 429, code: "LAB_BUSY" });
}

function estimate(lab, count) {
  const entries = [...lab.entries, ...lab.claims.map((c) => ({
    hash: c.hash, weights: c.weights, scores: Array(count).fill(0.123456789012345),
    ranking: Array.from({ length: count }, (_, i) => i), ranks: Array(count).fill(count),
    discriminates: true,
  }))];
  // Include space for MongoDB timestamps, identifiers and numeric encoding differences.
  return bsonSize({ ...lab, entries }) + 1024 + lab.claims.length * count * 8;
}

export async function claimVariants(base, vectors, { strict = false } = {}) {
  const token = randomUUID();
  return mutate(base, (lab) => {
    const existing = new Set(lab.entries.map((v) => v.hash));
    const pending = new Set(lab.claims.map((v) => v.hash));
    const active = new Set(lab.claims.map((v) => v.token)).size;
    const claimed = [], waiting = [];
    let limited = false;
    for (const vector of vectors) {
      if (existing.has(vector.hash)) continue;
      if (pending.has(vector.hash)) { waiting.push(vector.hash); continue; }
      if (active >= LAB_LIMITS.concurrentClaims
        || lab.entries.length + lab.claims.length >= LAB_LIMITS.totalVariants) {
        limited = true; continue;
      }
      const claim = { ...vector, token, expiresAt: Date.now() + LEASE_MS };
      lab.claims.push(claim);
      if (estimate(lab, base.alternativeIds.length) > LAB_LIMITS.bsonBytes) {
        lab.claims.pop(); limited = true; continue;
      }
      claimed.push(vector); pending.add(vector.hash);
    }
    if (strict && limited) throw full();
    return { token, claimed, waiting, limited,
      hits: lab.entries.filter((v) => vectors.some((x) => x.hash === v.hash)) };
  });
}

export async function renewClaim(base, token) {
  return mutate(base, (lab) => {
    for (const claim of lab.claims) if (claim.token === token) claim.expiresAt = Date.now() + LEASE_MS;
  });
}

export async function finishClaim(base, token, results) {
  return mutate(base, (lab) => {
    const owned = new Set(lab.claims.filter((c) => c.token === token).map((c) => c.hash));
    if (results.some((r) => !owned.has(r.hash))) {
      throw new AppError("Experimental lab lease expired. Retry the request.", { statusCode: 409, code: "LAB_LEASE_EXPIRED" });
    }
    const weights = new Map(lab.claims.filter((c) => c.token === token).map((c) => [c.hash, c.weights]));
    lab.entries.push(...results.map((r) => ({ ...r, weights: weights.get(r.hash) })));
    lab.claims = lab.claims.filter((c) => c.token !== token);
    if (estimate(lab, base.alternativeIds.length) > LAB_LIMITS.bsonBytes) throw full();
    if (results.length && lab.status === "unavailable") {
      lab.status = "partial"; lab.reason = "precompute_incomplete";
    }
  });
}

export async function releaseClaim(base, token) {
  return mutate(base, (lab) => { lab.claims = lab.claims.filter((c) => c.token !== token); });
}

export async function setLabStatus(base, status, reason = null) {
  return mutate(base, (lab) => {
    if (lab.status === "ready") return "ready";
    if (status === "unavailable" && lab.entries.length > 1) status = "partial";
    lab.status = status; lab.reason = reason;
    return status;
  });
}
