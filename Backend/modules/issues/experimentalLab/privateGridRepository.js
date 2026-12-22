import { createHash, randomUUID } from "node:crypto";
import { IssueLabSliderGrid } from "../../../models/IssueLabSliderGrids.js";
import { gridSize } from "./sliderGridRepository.js";
import { requireSaveCapability } from "./saveConfirmationContract.js";

export const PRIVATE_GRID_VERSION = 1;
export const PRIVATE_GRID_LIMITS = Object.freeze({
  criteria: 8, alternatives: 64, points: 816, cellWork: 320_000, curveCells: 10_000,
  batch: 32, bsonBytes: 4 * 1024 * 1024, requestMs: 8_000, totalMs: 20_000,
  leaseMs: 45_000, retryMs: 30_000, attempts: 3, concurrent: 2,
});

export function privateGridKey(base, model) {
  const capability = requireSaveCapability(base.issue);
  if (capability.modelKey !== model) throw new TypeError("Invalid grid capability.");
  const scopeHash = createHash("sha256").update(JSON.stringify([
    "private-numeric-weight-grid", PRIVATE_GRID_VERSION, model, capability.capability,
    capability.version, base.token, base.officialAttempt.request.body, base.evidence,
  ])).digest("hex");
  return { issue: base.issueId, baseAttempt: base.token.executionAttemptId,
    cacheVersion: PRIVATE_GRID_VERSION, scopeHash };
}

export const readPrivateGrid = (base, model) => IssueLabSliderGrid.findOne(privateGridKey(base, model)).lean();

export async function claimPrivateGrid(base, model, now = new Date()) {
  const key = privateGridKey(base, model), claimToken = randomUUID();
  const leaseUntil = new Date(now.getTime() + PRIVATE_GRID_LIMITS.leaseMs);
  try {
    const inserted = await IssueLabSliderGrid.updateOne(key, { $setOnInsert: {
      ...key, baseStageResult: base.token.stageResultId, status: "building",
      claimToken, leaseUntil, attempts: 1,
    } }, { upsert: true });
    if (inserted.upsertedCount) return claimToken;
  } catch (error) { if (error?.code !== 11000) throw error; }
  const reclaimed = await IssueLabSliderGrid.updateOne({ ...key, attempts: { $lt: PRIVATE_GRID_LIMITS.attempts },
    $or: [{ status: "building", leaseUntil: { $lte: now } },
      { status: "unavailable", reason: "calculation_failed", retryAfter: { $lte: now } }] },
  { $set: { status: "building", claimToken, leaseUntil, reason: null, retryAfter: null }, $inc: { attempts: 1 } });
  return reclaimed.modifiedCount ? claimToken : null;
}

export async function finishPrivateGrid(base, model, claimToken, result) {
  const key = privateGridKey(base, model);
  if (gridSize({ ...key, ...result }) + 4096 > PRIVATE_GRID_LIMITS.bsonBytes)
    result = { status: "unavailable", reason: "byte_limit", curves: null, entries: null, metrics: result.metrics };
  const retryAfter = result.reason === "calculation_failed" ? new Date(Date.now() + PRIVATE_GRID_LIMITS.retryMs) : null;
  const updated = await IssueLabSliderGrid.updateOne({ ...key, status: "building", claimToken, leaseUntil: { $gt: new Date() } },
    { $set: { ...result, retryAfter, claimToken: null, leaseUntil: null } });
  return updated.modifiedCount === 1;
}
