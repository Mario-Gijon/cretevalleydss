import axios from "axios";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { AppError } from "../../../utils/common/errors.js";
import { getIssueByIdOrThrow, assertUserCanAccessIssue } from "../shared/queries.js";
import { matchesNumericRequestMatrix } from "../shared/verifyNumericRequestMatrix.js";
import { normalizeModelExecutionResult } from "../modelExecution/normalizeModelExecutionResult.js";
import { unwrapModelApiResponse } from "../../../services/modelApi/modelResponse.js";
import { requireSaveCapability, signSaveConfirmation } from "./saveConfirmationContract.js";
import { makeVector, makeRecordedVector, resolveLabVector, assertBaseToken, parseRunRequest } from "./weightContract.js";
import { privateWeightAdapter } from "./privateWeightModelRegistry.js";

const clone = v => JSON.parse(JSON.stringify(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const conflict = model => { throw new AppError(`The official ${model.toUpperCase()} snapshot changed or is unavailable.`, {
  statusCode: 409, code: "LAB_BASE_STALE",
}); };
const invalid = model => { throw new AppError(`Invalid ${model.toUpperCase()} scenario evidence.`, {
  statusCode: 503, code: "LAB_EVIDENCE_INVALID",
}); };

export async function loadPrivateWeights(model, { issueId, userId }) {
  const adapter = privateWeightAdapter(model);
  const issue = await getIssueByIdOrThrow(issueId);
  await assertUserCanAccessIssue({ issue, userId });
  if (requireSaveCapability(issue).modelKey !== model) conflict(model);
  const stage = await IssueStageResult.findOne({ issue: issue._id, stage: "alternativeEvaluation",
    consensusPhase: issue.consensusPhase }).lean();
  const attempt = stage?.executionAttempt && await IssueExecutionAttempt.findOne({
    _id: stage.executionAttempt, issue: issue._id, scope: "issueStage", evaluationStage: "alternativeEvaluation",
    consensusPhase: issue.consensusPhase, status: "succeeded", "application.status": "applied",
    "application.entityType": "stageResult", "application.entityId": { $in: [stage._id, String(stage._id)] },
  }).lean();
  if (adapter.verifyRequestMatrix) {
    const e = stage?.result?.rawOutput?.[model + "Ranking"];
    const limit = adapter.ratioLimit;
    if (!Array.isArray(e?.exactMatrix) || e.exactMatrix.length > 64
      || e.exactMatrix.some(row => !Array.isArray(row) || row.length > 32
        || row.some(v => typeof v !== "string" || v.length > limit))) conflict(model);
  }
  let verified;
  try { verified = adapter.makeBase({ issue, stage, attempt }, { forSave: true }); } catch { conflict(model); }
  const evidence = verified.evidence;
  if (adapter.verifyRequestMatrix && (!adapter.validate(attempt.normalizedResult)
    || !matchesNumericRequestMatrix(attempt.request.body, evidence))) conflict(model);
  const criterionIds = [...evidence.criterionIds].sort();
  const baseWeights = criterionIds.map(id => evidence.weights[evidence.criterionIds.indexOf(id)]);
  const token = { version: 1, stageResultId: String(stage._id), executionAttemptId: String(attempt._id),
    modelId: String(issue.model), snapshotHash: verified.token.snapshotHash };
  const vector = adapter.recordedWeights ? makeRecordedVector(criterionIds, baseWeights) : makeVector(criterionIds, baseWeights, true);
  return { issueId: String(issue._id), issue, officialStage: stage, officialAttempt: attempt, token,
    evidence, criterionIds, alternativeIds: [...evidence.alternativeIds], baseWeights, vector };
}

export function resolvePrivateWeights(model, base, input) {
  const adapter = privateWeightAdapter(model);
  const vector = resolveLabVector(base, input, { equalRedistribution: adapter.equalRedistribution === true });
  return { hash: vector.hash, weights: vector.hash === base.vector.hash ? [...base.baseWeights] : vector.weights };
}

export function privateWeightsExecutionInput(base, vector) {
  const input = clone(base.officialAttempt.request.body);
  if (vector.hash === base.vector.hash && same(vector.weights, base.baseWeights)) return input;
  const weights = Object.fromEntries(base.criterionIds.map((id, i) => [id, vector.weights[i]]));
  input.modelParameters = { ...input.modelParameters, weights };
  if (Object.hasOwn(input.context, "weights")) input.context.weights = clone(weights);
  return input;
}

export function normalizePrivateWeightsResult(model, result, base, vector) {
  const adapter = privateWeightAdapter(model);
  const raw = result?.rawOutput, e = raw?.[model + "Ranking"], official = base.evidence;
  const weights = official.criterionIds.map(id => vector.weights[base.criterionIds.indexOf(id)]);
  if (!adapter.validate(result)
    || ["version", "alternativeIds", "criterionIds", "directions", "exactMatrix"].some(k => !same(e?.[k], official[k]))
    || !same(e.weights, weights) || !same(raw.collective_matrix, base.officialStage.result.rawOutput.collective_matrix)
    || !same(result.collectiveEvaluations, base.officialAttempt.normalizedResult.collectiveEvaluations)) invalid(model);
  if (adapter.checkNames) {
    const names = new Map(base.officialAttempt.request.body.context.alternatives.map(a => [a.id, a.name]));
    if (result.rankedAlternatives.some(a => names.get(a.alternativeId) !== a.name)) invalid(model);
  }
  return normalizeModelExecutionResult({ result, options: { allowTies: true } });
}

export function privateConfirmationOutcome(model, result) {
  const raw = result.rawOutput, e = raw[model + "Ranking"];
  return { scores: raw.collective_scores, ranking: raw.collective_ranking, ranks: e.ranks,
    discriminates: e.status !== "no-discrimination",
    ...privateWeightAdapter(model).confirmationEvidence(raw, e) };
}

export const PRIVATE_WEIGHTS_TRANSPORT = Object.freeze({ timeout: 120000, maxRedirects: 0,
  maxBodyLength: 4 * 1024 * 1024, maxContentLength: 4 * 1024 * 1024 });

export async function previewPrivateWeights(model, { issueId, userId, body, httpClient = axios,
  serviceBaseUrl = process.env.DECISION_MODELS_SERVICE_BASE_URL || "http://localhost:7000" }) {
  const request = parseRunRequest(body), adapter = privateWeightAdapter(model);
  const base = await loadPrivateWeights(model, { issueId, userId });
  assertBaseToken(base.token, request.base);
  const vector = resolvePrivateWeights(model, base, request.input);
  let response;
  try {
    response = await httpClient.post(serviceBaseUrl.replace(/\/+$/, "") + adapter.path,
      privateWeightsExecutionInput(base, vector), PRIVATE_WEIGHTS_TRANSPORT);
  } catch { throw new AppError(`${model.toUpperCase()} calculation failed.`, { statusCode: 503, code: "LAB_UNAVAILABLE" }); }
  const result = normalizePrivateWeightsResult(model, unwrapModelApiResponse(response), base, vector);
  const current = await loadPrivateWeights(model, { issueId, userId });
  assertBaseToken(current.token, base.token);
  return { base: base.token, hash: vector.hash, weights: base.criterionIds.map((criterionId, i) => ({
    criterionId, weight: vector.weights[i],
  })), ranking: result.rankedAlternatives, status: result.rawOutput[model + "Ranking"].status,
    confirmationToken: signSaveConfirmation({ issue: current.issue, base: current, userId, vector,
      outcome: privateConfirmationOutcome(model, result) }) };
}
