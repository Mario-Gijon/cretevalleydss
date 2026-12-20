import axios from "axios";
import http from "node:http";
import https from "node:https";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { AppError, createBadRequestError } from "../../../utils/common/errors.js";
import { hasNumericWeightsLab } from "../../decisionPlugins/experimentalLabCapability.js";
import { assertUserCanAccessIssue, getIssueByIdOrThrow } from "../shared/queries.js";
import { createWorkflowNotification } from "../notifications/createWorkflowNotification.js";
import {
  assertBaseToken, buildWeightGrid, LAB_LIMITS, makeBaseContract, parseRunRequest,
  resolveLabVector, toEvidenceOrder, validateOutcome,
} from "./weightContract.js";
import {
  baseEntry, claimVariants, finishClaim, initializeLab, readLab, releaseClaim, renewClaim, setLabStatus,
} from "./labRepository.js";

const unavailable = () => new AppError("Experimental lab is unavailable.", { statusCode: 503, code: "LAB_UNAVAILABLE" });
const conflict = () => new AppError("The official base execution is unavailable.", { statusCode: 409, code: "LAB_BASE_UNAVAILABLE" });

export async function loadOfficialLabBase(issue) {
  if (!hasNumericWeightsLab(issue.experimentalLabCapability)) {
    throw createBadRequestError("This issue does not support Experimental Lab.", { code: "LAB_UNSUPPORTED" });
  }
  const stage = await IssueStageResult.findOne({
    issue: issue._id, stage: "alternativeEvaluation", consensusPhase: issue.consensusPhase,
  }).lean();
  if (!stage?.executionAttempt) throw conflict();
  const attempt = await IssueExecutionAttempt.findOne({
    _id: stage.executionAttempt, issue: issue._id, scope: "issueStage",
    evaluationStage: "alternativeEvaluation", consensusPhase: issue.consensusPhase,
    status: "succeeded", "application.status": "applied", "application.entityType": "stageResult",
    "application.entityId": { $in: [stage._id, String(stage._id)] },
  }).lean();
  if (!attempt || String(attempt.modelContext?.modelId) !== String(issue.model)
    || attempt.modelContext?.apiModelKey !== issue.apiModelKey
    || stage.result?.modelExecution?.apiModelKey !== issue.apiModelKey
    || attempt.request?.body?.context?.issue?.id !== String(issue._id)) throw conflict();
  try { return { ...makeBaseContract({ issue, stage, attempt }), issueId: String(issue._id),
    officialStage: stage, officialAttempt: attempt }; }
  catch { throw conflict(); }
}

let activeRequests = 0;
const connectionAgent = (Agent, connectedEvent) => new class extends Agent {
  createConnection(options, callback) {
    const socket = super.createConnection(options, callback);
    const timer = setTimeout(() => socket.destroy(new Error("Experimental lab connection timed out.")), 15_000);
    timer.unref?.();
    const clear = () => clearTimeout(timer);
    socket.once(connectedEvent, clear);
    socket.once("close", clear);
    socket.setKeepAlive(true, 10_000);
    return socket;
  }
}({ keepAlive: true, maxSockets: 16, maxFreeSockets: 4 });
const httpAgent = connectionAgent(http.Agent, "connect");
const httpsAgent = connectionAgent(https.Agent, "secureConnect");

export async function requestLabVariants(base, vectors, {
  httpClient = axios,
  serviceBaseUrl = process.env.DECISION_MODELS_SERVICE_BASE_URL || "http://localhost:7000",
} = {}) {
  if (!vectors.length) return [];
  if (activeRequests >= 16) throw new AppError("Experimental lab is busy. Retry later.", {
    statusCode: 429, code: "LAB_BUSY",
  });
  activeRequests++;
  try {
    const response = await httpClient.post(
      `${serviceBaseUrl.replace(/\/+$/, "")}/experimental-lab/topsis`,
      { evidence: base.evidence, rankingMode: base.rankingMode,
        variants: vectors.map((v) => ({ hash: v.hash, weights: toEvidenceOrder(base, v) })) },
      // The calculation has bounded dimensions. Allow valid work to finish.
      { timeout: 0, httpAgent, httpsAgent, maxRedirects: 0,
        maxBodyLength: 4 * 1024 * 1024, maxContentLength: 2 * 1024 * 1024 }
    );
    const data = response?.data?.data;
    if (response?.data?.success !== true || data?.version !== 1 || !Array.isArray(data.variants)
      || data.variants.length !== vectors.length) throw unavailable();
    const expected = new Set(vectors.map((v) => v.hash));
    const results = [];
    for (const entry of data.variants) {
      if (!expected.delete(entry?.hash)) throw unavailable();
      validateOutcome(entry, base.alternativeIds.length);
      results.push({ hash: entry.hash, scores: entry.scores, ranking: entry.ranking,
        ranks: entry.ranks, discriminates: entry.discriminates });
    }
    return results;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw unavailable();
  } finally { activeRequests--; }
}

async function computeClaim(base, claim, dependencies) {
  if (!claim.claimed.length) return;
  let renewing = false;
  const timer = setInterval(async () => {
    if (renewing) return;
    renewing = true;
    try { await renewClaim(base, claim.token); } catch { /* A lost lease is fenced at completion. */ }
    finally { renewing = false; }
  }, 15_000);
  timer.unref?.();
  try {
    const results = await requestLabVariants(base, claim.claimed, dependencies);
    await finishClaim(base, claim.token, results);
    return results;
  } finally {
    clearInterval(timer);
    await releaseClaim(base, claim.token).catch(() => {});
  }
}

async function notifyDegraded(issue, status) {
  await createWorkflowNotification({
    recipientId: issue.ownerId, issue, type: "experimentalLabDegraded",
    eventKey: `experimental-lab:${issue._id}:${issue.consensusPhase}:${status}`,
    message: status === "partial"
      ? "Experimental Lab is partially available. Some weight experiments could not be prepared."
      : "Experimental Lab could not be prepared. The official result is available.",
  });
}

// Called only after the official stage and execution attempt have been applied.
export async function tryPrepareExperimentalLab({ issue, dependencies = {} }) {
  if (issue.enableExperimentalLab !== true || !hasNumericWeightsLab(issue.experimentalLabCapability)) return;
  let base;
  try {
    issue = await getIssueByIdOrThrow(issue._id);
    if (issue.active !== false || issue.currentStage !== "finished" || issue.enableExperimentalLab !== true) return;
    base = await loadOfficialLabBase(issue);
    const initialized = await initializeLab(base);
    if (initialized.status === "ready") return;
    const grid = buildWeightGrid(base);
    let limited = grid.truncated, failed = false;
    const vectors = grid.vectors.filter((v) => v.hash !== base.vector.hash);
    for (let offset = 0; offset < vectors.length; offset += 30) {
      const claim = await claimVariants(base, vectors.slice(offset, offset + 30));
      limited ||= claim.limited || claim.waiting.length > 0;
      try { await computeClaim(base, claim, dependencies); }
      catch { failed = true; }
    }
    const lab = await readLab(base);
    const present = new Set(lab.entries.map((entry) => entry.hash));
    const complete = !limited && !failed && grid.vectors.every((v) => present.has(v.hash));
    const status = lab.entries.length <= 1 ? "unavailable" : complete ? "ready" : "partial";
    const finalStatus = await setLabStatus(base, status, status === "ready" ? null
      : failed ? "calculation_failed" : limited ? "capacity_or_pending" : "no_adjustable_variants");
    if (finalStatus !== "ready") await notifyDegraded(issue, finalStatus).catch(() => {});
  } catch {
    const stored = base ? await readLab(base).catch(() => null) : null;
    const status = (stored?.entries.length ?? 0) > 1 ? "partial" : "unavailable";
    const finalStatus = base ? await setLabStatus(base, status, "precompute_failed").catch(() => status) : status;
    if (finalStatus !== "ready") await notifyDegraded(issue, finalStatus).catch(() => {});
  }
}

async function authorizedBase({ issueId, userId }) {
  const issue = await getIssueByIdOrThrow(issueId);
  await assertUserCanAccessIssue({ issue, userId, message: "You are not allowed to access this finished issue" });
  if (issue.active !== false || issue.currentStage !== "finished") {
    throw createBadRequestError("Experimental Lab requires a finished issue.", { field: "issueId" });
  }
  return { issue, base: await loadOfficialLabBase(issue) };
}

const publicEntry = ({ hash, weights, scores, ranking, ranks, discriminates }) =>
  ({ hash, weights, scores, ranking, ranks, discriminates });

export async function getExperimentalLab(input) {
  const { issue, base } = await authorizedBase(input);
  const lab = issue.enableExperimentalLab === true ? await readLab(base) : null;
  const status = issue.enableExperimentalLab !== true ? "disabled" : lab?.status ?? "unavailable";
  return {
    version: 1, base: base.token, status, reason: lab?.reason ?? null,
    canRun: true, showLab: (status === "ready" || status === "partial") && (lab?.entries.length ?? 0) > 1,
    criterionIds: base.criterionIds, alternativeIds: base.alternativeIds,
    baseHash: base.vector.hash,
    entries: (lab?.entries ?? [baseEntry(base)]).map(publicEntry),
  };
}

// Opting out never creates a Lab document. Explicit runs use a bounded, short-lived
// process cache, including in-flight promises, so repeated requests share work.
const transient = new Map();
const TRANSIENT_TTL = 15 * 60_000;
async function runTransient(base, vector, dependencies) {
  const now = Date.now();
  for (const [key, item] of transient) {
    if (item.expiresAt < now && !item.running.size) transient.delete(key);
  }
  const key = base.token.snapshotHash;
  let cache = transient.get(key);
  if (!cache) {
    if (transient.size >= 64) throw new AppError("Experimental lab cache is full.", { statusCode: 429, code: "LAB_CAPACITY_REACHED" });
    cache = { expiresAt: now + TRANSIENT_TTL, entries: new Map([[base.vector.hash, baseEntry(base)]]), running: new Map() };
    transient.set(key, cache);
  }
  if (cache.entries.has(vector.hash)) return cache.entries.get(vector.hash);
  if (cache.running.has(vector.hash)) return cache.running.get(vector.hash);
  if (cache.entries.size + cache.running.size >= 33 || cache.running.size >= LAB_LIMITS.concurrentClaims) {
    throw new AppError("Experimental lab capacity has been reached.", { statusCode: 429, code: "LAB_CAPACITY_REACHED" });
  }
  const promise = (async () => {
    const [result] = await requestLabVariants(base, [vector], dependencies);
    const entry = { ...result, weights: vector.weights };
    if (Buffer.byteLength(JSON.stringify([...cache.entries.values(), entry])) > LAB_LIMITS.bsonBytes) {
      throw new AppError("Experimental lab cache is full.", { statusCode: 429, code: "LAB_CAPACITY_REACHED" });
    }
    cache.entries.set(vector.hash, entry);
    cache.expiresAt = Date.now() + TRANSIENT_TTL;
    return entry;
  })();
  cache.running.set(vector.hash, promise);
  try { return await promise; } finally { cache.running.delete(vector.hash); }
}

export async function runExperimentalLab({ issueId, userId, body, dependencies = {} }) {
  const request = parseRunRequest(body);
  const { issue, base } = await authorizedBase({ issueId, userId });
  assertBaseToken(base.token, request.base);
  const vector = resolveLabVector(base, request.input);
  if (vector.hash === base.vector.hash) return { status: "ready", entry: publicEntry(baseEntry(base)) };
  if (issue.enableExperimentalLab !== true) {
    return { status: "ready", entry: publicEntry(await runTransient(base, vector, dependencies)) };
  }
  await initializeLab(base);
  const claim = await claimVariants(base, [vector], { strict: true });
  if (claim.hits.length) return { status: "ready", entry: publicEntry(claim.hits[0]) };
  if (claim.waiting.length) return { status: "pending", hash: vector.hash };
  const [result] = await computeClaim(base, claim, dependencies);
  return { status: "ready", entry: publicEntry({ ...result, weights: vector.weights }) };
}
