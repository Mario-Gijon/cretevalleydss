import axios from "axios";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { AppError, createConflictError, createForbiddenError } from "../../../utils/common/errors.js";
import { sameId } from "../../../utils/common/ids.js";
import { getIssueByIdOrThrow, assertUserCanAccessIssue } from "../shared/queries.js";
import {
  makeVikorBaseContract, normalizeVikorStrategyResult, resolveVikorStrategy, signVikorPreview,
} from "./vikorStrategyContract.js";
import { assertBaseToken, parseRunRequest } from "./weightContract.js";

export const VIKOR_STRATEGY_PATH = "/experimental-lab/vikor/scenario";

export async function authorizedVikorBase({ issueId, userId }) {
  const issue = await getIssueByIdOrThrow(issueId);
  await assertUserCanAccessIssue({ issue, userId });
  if (!sameId(issue.ownerId, userId)) throw createForbiddenError("Only the owner can save VIKOR Lab scenarios.");
  if (issue.active !== false || issue.currentStage !== "finished" || issue.isConsensus === true
    || issue.simulateConsensus === true || issue.apiModelKey !== "vikor"
    || issue.evaluationStructureKey !== "alternativeCriteriaMatrix" || issue.apiEndpoint?.path !== "/vikor") {
    throw createConflictError("This issue does not support the VIKOR strategy Lab.", { code: "LAB_UNSUPPORTED" });
  }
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
  return { issue, base: makeVikorBaseContract({ issue, stage, attempt }) };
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
