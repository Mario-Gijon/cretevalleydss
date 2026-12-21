import axios from "axios";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { AppError, createBadRequestError, createConflictError, createForbiddenError } from "../../../utils/common/errors.js";
import { sameId } from "../../../utils/common/ids.js";
import { hasVikorWeightsLab } from "../../decisionPlugins/experimentalLabCapability.js";
import { getIssueByIdOrThrow, assertUserCanAccessIssue } from "../shared/queries.js";
import {
  makeVikorBaseContract, normalizeVikorStrategyResult, normalizeVikorWeightsResult,
  resolveVikorStrategy, resolveVikorWeightsStrategy, signVikorPreview,
} from "./vikorStrategyContract.js";
import { assertBaseToken, parseRunRequest } from "./weightContract.js";
import { readSliderGrid } from "./sliderGridRepository.js";

export const VIKOR_STRATEGY_PATH = "/experimental-lab/vikor/scenario";

export async function loadVikorBase({ issueId, userId }, ownerOnly) {
  const issue = await getIssueByIdOrThrow(issueId);
  await assertUserCanAccessIssue({ issue, userId });
  if (!hasVikorWeightsLab(issue.experimentalLabCapability) || issue.enableExperimentalLab !== true) {
    throw createConflictError("VIKOR Lab was not enabled for this issue.", { code: "LAB_UNSUPPORTED" });
  }
  if (ownerOnly && !sameId(issue.ownerId, userId)) throw createForbiddenError("Only the owner can save VIKOR Lab scenarios.");
  if (issue.active !== false || issue.currentStage !== "finished" || issue.isConsensus === true
    || issue.simulateConsensus === true || issue.apiModelKey !== "vikor"
    || issue.evaluationStructureKey !== "alternativeCriteriaMatrix" || issue.apiEndpoint?.path !== "/vikor") {
    throw createConflictError("This issue does not support the VIKOR strategy Lab.", { code: "LAB_UNSUPPORTED" });
  }
  return { issue, base: await loadVerifiedVikorSnapshot(issue) };
}

// Read-only Analysis uses the same official evidence checks without enabling Lab.
async function loadVerifiedVikorSnapshot(issue) {
  const stage = await IssueStageResult.findOne({ issue: issue._id, stage: "alternativeEvaluation",
    consensusPhase: issue.consensusPhase }).lean();
  if (!stage?.executionAttempt) throw createConflictError("The official VIKOR execution is unavailable.", { code: "LAB_BASE_UNAVAILABLE" });
  const attempt = await IssueExecutionAttempt.findOne({
    _id: stage.executionAttempt, issue: issue._id, scope: "issueStage",
    evaluationStage: "alternativeEvaluation", consensusPhase: issue.consensusPhase,
    status: "succeeded", "application.status": "applied", "application.entityType": "stageResult",
    "application.entityId": { $in: [stage._id, String(stage._id)] },
  }).lean();
  if (!attempt || String(attempt.modelContext?.modelId) !== String(issue.model)
    || attempt.modelContext?.apiModelKey !== "vikor" || attempt.modelContext?.apiEndpointPath !== "/vikor"
    || attempt.request?.apiEndpointPath !== "/vikor" || attempt.request?.method !== "POST"
    || stage.result?.modelExecution?.apiModelKey !== "vikor"
    || stage.result?.modelExecution?.structureKey !== "alternativeCriteriaMatrix") {
    throw createConflictError("The official VIKOR execution is unavailable.", { code: "LAB_BASE_UNAVAILABLE" });
  }
  return makeVikorBaseContract({ issue, stage, attempt });
}

export function assertVikorWeightsEnabled(issue) {
  if (issue.enableExperimentalLab !== true || !hasVikorWeightsLab(issue.experimentalLabCapability)) {
    throw createConflictError("VIKOR weight experiments were not enabled for this issue.", { code: "LAB_UNSUPPORTED" });
  }
}

export async function readVikorWeightsLab(input) {
  const { issue, base } = await loadVikorBase(input, false);
  assertVikorWeightsEnabled(issue);
  const grid = await readSliderGrid(base, "vikor");
  return { base: base.token, v: base.officialV, criterionIds: base.criterionIds,
    alternativeIds: base.alternativeIds, weights: base.evidence.base.weights, canSave: sameId(issue.ownerId, input.userId),
    grid: grid ? { status: grid.status, reason: grid.reason, curves: grid.curves } : { status: "legacy" } };
}

export async function authorizedVikorBase(input) {
  return loadVikorBase(input, true);
}

export async function readVikorStrategyLab(input) {
  const { base } = await authorizedVikorBase(input);
  return { base: base.token, v: base.officialV };
}

export async function calculateVikorStrategy(base, strategy, {
  httpClient = axios, serviceBaseUrl = process.env.DECISION_MODELS_SERVICE_BASE_URL || "http://localhost:7000",
} = {}) {
  let response;
  try {
    response = await httpClient.post(`${serviceBaseUrl.replace(/\/+$/, "")}${VIKOR_STRATEGY_PATH}`,
      { evidence: base.evidence, hash: strategy.hash, v: strategy.v },
      { timeout: 120_000, maxRedirects: 0, maxBodyLength: 4 * 1024 * 1024, maxContentLength: 4 * 1024 * 1024 });
  } catch {
    throw new AppError("The VIKOR calculation failed. Retry the preview.", { statusCode: 503, code: "LAB_UNAVAILABLE" });
  }
  if (response?.data?.success !== true) throw new AppError("The VIKOR calculation could not be verified.", {
    statusCode: 503, code: "LAB_EVIDENCE_INVALID",
  });
  return normalizeVikorStrategyResult(response.data.data, base, strategy);
}

export async function calculateVikorWeights(base, strategy, {
  httpClient = axios, serviceBaseUrl = process.env.DECISION_MODELS_SERVICE_BASE_URL || "http://localhost:7000",
} = {}) {
  let response;
  try {
    response = await httpClient.post(`${serviceBaseUrl.replace(/\/+$/, "")}/experimental-lab/vikor/weights-scenario`,
      { evidence: base.evidence, hash: strategy.hash, v: strategy.v, weights: strategy.weights },
      { timeout: 120_000, maxRedirects: 0, maxBodyLength: 4 * 1024 * 1024, maxContentLength: 4 * 1024 * 1024 });
  } catch {
    throw new AppError("The VIKOR calculation failed. Retry the preview.", { statusCode: 503, code: "LAB_UNAVAILABLE" });
  }
  if (response?.data?.success !== true) throw invalidWeightEvidence();
  return normalizeVikorWeightsResult(response.data.data, base, strategy);
}

export async function previewVikorWeights({ issueId, userId, body, dependencies }) {
  const request = parseRunRequest(body);
  const { issue, base } = await loadVikorBase({ issueId, userId }, false);
  assertVikorWeightsEnabled(issue);
  assertBaseToken(base.token, request.base);
  const strategy = resolveVikorWeightsStrategy(base, request.input);
  const result = await calculateVikorWeights(base, strategy, dependencies);
  const raw = result.rawOutput, q = new Map(raw.flow_q.map(([i, value]) => [base.alternativeIds[i - 1], value]));
  return { base: base.token, v: strategy.v, weights: strategy.weights, hash: strategy.hash,
    ranking: result.rankedAlternatives.map(({ alternativeId, name, score, rank }) => ({
      id: alternativeId, name, score, rank, q: q.get(alternativeId) })),
    vikorRanking: raw.vikorRanking, solution: raw.solution.map(([i]) => base.alternativeIds[i - 1]),
    previewToken: sameId(issue.ownerId, userId) ? signVikorPreview({ base, strategy, userId, result }) : null };
}

export async function previewVikorStrategy({ issueId, userId, body, dependencies }) {
  const request = parseRunRequest(body);
  const { base } = await authorizedVikorBase({ issueId, userId });
  assertBaseToken(base.token, request.base);
  const strategy = resolveVikorStrategy(base, request.input);
  const result = await calculateVikorStrategy(base, strategy, dependencies);
  const raw = result.rawOutput;
  const q = new Map(raw.flow_q.map(([index, value]) => [base.alternativeIds[index - 1], value]));
  return { base: base.token, v: strategy.v, hash: strategy.hash,
    ranking: result.rankedAlternatives.map(({ alternativeId, name, score, rank }) => ({ id: alternativeId, name, score, rank, q: q.get(alternativeId) })),
    vikorRanking: raw.vikorRanking, solution: raw.solution.map(([index]) => base.alternativeIds[index - 1]),
    previewToken: signVikorPreview({ base, strategy, userId, result }) };
}

let activeWeightReads = 0;
const unit = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
const invalidWeightEvidence = () => new AppError("VIKOR weight sensitivity could not be verified.", {
  statusCode: 503, code: "LAB_EVIDENCE_INVALID",
});

export async function readVikorWeightSensitivity({ issueId, userId, query }, {
  httpClient = axios, serviceBaseUrl = process.env.DECISION_MODELS_SERVICE_BASE_URL || "http://localhost:7000",
} = {}) {
  const allowed = ["criterionId", "executionAttemptId", "snapshotHash"];
  if (!query || Object.keys(query).some((key) => !allowed.includes(key))
    || typeof query.criterionId !== "string" || !query.criterionId.length || query.criterionId.length > 128
    || typeof query.executionAttemptId !== "string" || !/^[a-f\d]{24}$/i.test(query.executionAttemptId)
    || (query.snapshotHash !== undefined && (typeof query.snapshotHash !== "string" || !/^[a-f\d]{64}$/.test(query.snapshotHash)))) {
    throw createBadRequestError("A VIKOR attempt and criterion are required.", { code: "LAB_INPUT_INVALID" });
  }
  const issue = await getIssueByIdOrThrow(issueId);
  await assertUserCanAccessIssue({ issue, userId });
  if (issue.active !== false || issue.currentStage !== "finished" || issue.isConsensus === true
    || issue.simulateConsensus === true || issue.apiModelKey !== "vikor"
    || issue.evaluationStructureKey !== "alternativeCriteriaMatrix" || issue.apiEndpoint?.path !== "/vikor") {
    throw createConflictError("This issue does not support VIKOR weight sensitivity.", { code: "LAB_UNSUPPORTED" });
  }
  const base = await loadVerifiedVikorSnapshot(issue);
  if (base.token.executionAttemptId !== query.executionAttemptId
    || (query.snapshotHash !== undefined && base.token.snapshotHash !== query.snapshotHash)) {
    throw createConflictError("The official VIKOR snapshot has changed.", { code: "LAB_BASE_STALE" });
  }
  const { criterionIds, weights } = base.evidence.base;
  const index = criterionIds.indexOf(query.criterionId);
  if (index < 0 || criterionIds.length < 2 || Math.abs(weights.reduce((a, b) => a + b, 0) - 1) > 1e-12
    || !weights.some((w, i) => i !== index && w > 0)) {
    throw createBadRequestError("This criterion cannot be redistributed.", { code: "LAB_INPUT_INVALID" });
  }
  if (base.alternativeIds.length > 64 || base.alternativeIds.length * criterionIds.length * 12 > 500_000)
    throw new AppError("This sensitivity exceeds the calculation limit.", { statusCode: 422, code: "LAB_CURVE_LIMIT" });
  const stored = issue.enableExperimentalLab === true ? await readSliderGrid(base, "vikor") : null;
  if (stored) {
    const curve = stored.curves?.criteria?.find((c) => c.criterionId === query.criterionId);
    if (!curve) throw new AppError("This weight grid is unavailable.", { statusCode: 503, code: "LAB_CURVE_UNAVAILABLE" });
    const q = new Map(base.evidence.official.flow_q.map(([i, value]) => [i - 1, value]));
    const samples = curve.samples.map(s => ({ weight: s.x, scores: s.q, ranks: s.ranks }));
    const official = { weight: weights[index], scores: base.alternativeIds.map((_, i) => q.get(i)),
      ranks: base.evidence.official.vikorRanking.ranks };
    const position = samples.findIndex(s => s.weight === official.weight);
    if (position < 0) samples.push(official); else samples[position] = official;
    samples.sort((a,b) => a.weight - b.weight);
    return { version: 1, source: "precomputed", criterionId: query.criterionId, v: base.officialV,
      samples, base: base.token, alternativeIds: base.alternativeIds };
  }
  if (activeWeightReads >= 4) throw new AppError("VIKOR sensitivity is busy. Retry shortly.", {
    statusCode: 429, code: "LAB_BUSY",
  });
  activeWeightReads++;
  try {
    let response;
    try {
      response = await httpClient.post(`${serviceBaseUrl.replace(/\/+$/, "")}/experimental-lab/vikor/weight-sensitivity`,
        { evidence: base.evidence, criterionId: query.criterionId },
        { timeout: 120_000, maxRedirects: 0, maxBodyLength: 4 * 1024 * 1024, maxContentLength: 4 * 1024 * 1024 });
    } catch {
      throw new AppError("VIKOR sensitivity is unavailable. Retry shortly.", { statusCode: 503, code: "LAB_UNAVAILABLE" });
    }
    const data = response?.data?.data, n = base.alternativeIds.length;
    const values = [...new Set([...Array.from({ length: 11 }, (_, i) => i / 10), weights[index]])].sort((a, b) => a - b);
    if (response?.data?.success !== true || data?.version !== 1 || data.criterionId !== query.criterionId
      || data.v !== base.officialV || !Array.isArray(data.samples) || data.samples.length !== values.length
      || data.samples.some((s, i) => s?.weight !== values[i] || !Array.isArray(s.scores) || s.scores.length !== n
        || !s.scores.every(unit) || !Array.isArray(s.ranks) || s.ranks.length !== n
        || !s.ranks.every((r) => Number.isInteger(r) && r >= 1 && r <= n))) throw invalidWeightEvidence();
    const official = data.samples.find((s) => s.weight === weights[index]);
    const q = new Map(base.evidence.official.flow_q.map(([i, value]) => [i - 1, value]));
    if (!official || official.scores.some((value, i) => value !== q.get(i))
      || official.ranks.some((rank, i) => rank !== base.evidence.official.vikorRanking.ranks[i])) throw invalidWeightEvidence();
    return { ...data, source: "legacy", base: base.token, alternativeIds: base.alternativeIds };
  } finally { activeWeightReads--; }
}
