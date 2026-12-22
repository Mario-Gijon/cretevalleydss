import { createHash } from "node:crypto";
import axios from "axios";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { IssueScenario } from "../../../models/IssueScenarios.js";
import { AppError, createBadRequestError, createConflictError } from "../../../utils/common/errors.js";
import { sameId } from "../../../utils/common/ids.js";
import { loadWaspasExperiment, resolveWaspasExperiment } from "../experimentalLab/waspasExperiments.js";
import { verifyWaspasConfirmation, waspasOutcomeHash } from "../experimentalLab/waspasPreviewContract.js";
import { assertBaseToken } from "../experimentalLab/weightContract.js";
import { executeTrackedDecisionModelRequest, expireTrackedDecisionModelRequest, markExecutionApplied, markExecutionApplicationFailed } from "../modelExecution/executionEvidence.js";
import { normalizeModelExecutionResult } from "../modelExecution/normalizeModelExecutionResult.js";
import { isValidWaspasRankingEvidence } from "../modelExecution/validateWaspasRankingEvidence.js";
import { tryGenerateFinishedIssueExecutionAnalysis } from "../resultsAnalysis/index.js";
import { persistScenarioRuns } from "./persistScenarioRuns.js";

const PATH = "/experimental-lab/waspas/scenario-v1";
const clone = value => JSON.parse(JSON.stringify(value));
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const idFor = value => digest(value).slice(0, 24);
const keys = (value, names) => value !== null && typeof value === "object" && !Array.isArray(value)
  && Object.keys(value).length === names.length && names.every(k => Object.hasOwn(value, k));
const conflict = message => { throw createConflictError(message, { code: "WASPAS_SCENARIO_CONFLICT" }); };
const invalid = () => { throw createBadRequestError("Invalid WASPAS scenario request.", { code: "WASPAS_SCENARIO_INVALID" }); };
const restart = () => { throw createConflictError("Start a new save request.", { code: "LAB_SCENARIO_RESTART" }); };
const badEvidence = () => { throw new AppError("Invalid WASPAS scenario evidence.", { statusCode: 503, code: "LAB_EVIDENCE_INVALID" }); };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseWaspasScenario(body) {
  if (!keys(body, ["targetModelId", "scenarioName", "scenarioDescription", "waspasScenario"])
    || typeof body.targetModelId !== "string" || !/^[a-f\d]{24}$/i.test(body.targetModelId)
    || typeof body.scenarioName !== "string" || !body.scenarioName.trim() || body.scenarioName.trim().length > 120
    || typeof body.scenarioDescription !== "string" || body.scenarioDescription.trim().length > 320) invalid();
  const lab = body.waspasScenario;
  if (!keys(lab, ["version", "base", "input", "hash", "confirmationToken", "requestId"]) || lab.version !== 1
    || !keys(lab.base, ["version", "stageResultId", "executionAttemptId", "modelId", "snapshotHash"])
    || typeof lab.hash !== "string" || !/^[a-f\d]{64}$/.test(lab.hash)
    || typeof lab.requestId !== "string" || !uuid.test(lab.requestId)
    || typeof lab.confirmationToken !== "string" || lab.confirmationToken.length > 1024) invalid();
  return { ...body, scenarioName: body.scenarioName.trim(), scenarioDescription: body.scenarioDescription.trim() };
}

function executionInput(base, variant) {
  const input = clone(base.officialAttempt.request.body);
  const weights = Object.fromEntries(base.evidence.criterionIds.map((id, i) => [id, variant.weights[i]]));
  input.modelParameters = { ...input.modelParameters, weights, lambda: variant.lambda };
  if (Object.hasOwn(input.context, "weights")) input.context.weights = clone(weights);
  return input;
}

export function normalizeWaspasScenario(data, base, variant, expected) {
  const raw = data?.rawOutput, e = raw?.waspasRanking;
  if (data?.version !== 1 || data.hash !== variant.hash || !e
    || ["version", "variant", "alternativeIds", "criterionIds", "directions", "exactMatrix"].some(k =>
      JSON.stringify(e[k]) !== JSON.stringify(base.evidence[k]))
    || JSON.stringify(e.weights) !== JSON.stringify(variant.weights) || e.lambda !== variant.lambda
    || JSON.stringify(raw.collective_matrix) !== JSON.stringify(base.officialStage.result.rawOutput.collective_matrix)) badEvidence();
  const outcome = { scores: raw.collective_scores, ranks: e.ranks, ranking: raw.collective_ranking, status: e.status };
  if (waspasOutcomeHash(outcome) !== expected) conflict("The confirmed WASPAS result changed.");
  const original = base.officialAttempt.normalizedResult;
  const rawOutput = { ...clone(original.rawOutput), ...clone(raw) };
  const names = new Map(base.officialAttempt.request.body.context.alternatives.map(a => [a.id, a.name]));
  const result = { ...clone(original), rawOutput, rankedAlternatives: raw.collective_ranking.map(i => ({
    alternativeId: e.alternativeIds[i], name: names.get(e.alternativeIds[i]), score: raw.collective_scores[i], rank: e.ranks[i],
  })) };
  if (!isValidWaspasRankingEvidence(result)) badEvidence();
  return normalizeModelExecutionResult({ result, options: { allowTies: true } });
}

async function finish(attempt, generateAnalysis) {
  const meta = attempt.modelContext.labScenario, input = attempt.request.executionInput;
  try {
    const current = await loadWaspasExperiment({ issueId: String(attempt.issue), userId: String(attempt.actorUser) });
    assertBaseToken(current.token, meta.base);
  } catch (error) {
    await markExecutionApplicationFailed({ attemptId: attempt._id, error });
    throw error;
  }
  const scenario = await persistScenarioRuns({
    actorId: attempt.actorUser,
    fields: { _id: meta.scenarioId, issue: attempt.issue, createdBy: attempt.actorUser, targetModel: meta.base.modelId,
      name: meta.name, description: meta.description, config: {
        parameterOverrides: { weights: clone(input.modelParameters.weights), lambda: meta.lambda },
        experimentalLab: { version: 1, strategy: "waspas", base: meta.base, hash: meta.hash,
          weights: meta.weights, lambda: meta.lambda, requestId: meta.requestId, source: { kind: "dms" } },
      } },
    runs: [{ context: { evaluationPhase: meta.phase, stageResultId: meta.base.stageResultId, domainType: "numeric" },
      requestSnapshot: input, standardResult: attempt.normalizedResult, rawOutput: attempt.normalizedResult.rawOutput,
      modelExecution: { kind: "decisionModelsService", structureKey: "alternativeCriteriaMatrix", apiModelKey: "waspas",
        apiEndpointPath: PATH, executionAttemptId: String(attempt._id), startedAt: attempt.startedAt,
        completedAt: attempt.completedAt, durationMs: attempt.durationMs },
      executionAttempt: attempt, provenance: { version: 1, strategy: "waspas", base: meta.base, hash: meta.hash } }],
  });
  await generateAnalysis({ issueId: attempt.issue, userId: attempt.actorUser, executionKey: String(scenario._id) }).catch(() => null);
  return { status: "ready", scenarioId: String(scenario._id) };
}

async function replay(id, fingerprint, issue, userId, generateAnalysis) {
  const attempt = await IssueExecutionAttempt.findOne({ _id: id, issue: issue._id, scope: "scenario", actorType: "user", actorUser: userId }).lean();
  if (!attempt || !sameId(attempt.issue, issue._id) || !sameId(attempt.actorUser, userId) || attempt.scope !== "scenario"
    || attempt.modelContext?.apiModelKey !== "waspas" || attempt.modelContext?.labScenario?.strategy !== "waspas"
    || attempt.modelContext.labScenario.fingerprint !== fingerprint) conflict("Request ID was used for a different scenario.");
  if (attempt.status === "failed" || attempt.application?.status === "failed") restart();
  if (attempt.status === "running") {
    if (Date.now() - new Date(attempt.startedAt).getTime() < 180_000) return { status: "pending" };
    if (await expireTrackedDecisionModelRequest(attempt)) restart();
    return replay(id, fingerprint, issue, userId, generateAnalysis);
  }
  if (attempt.status !== "succeeded") restart();
  const scenario = await IssueScenario.findOne({ _id: attempt.modelContext.labScenario.scenarioId,
    issue: issue._id, createdBy: userId }).lean();
  if (scenario && attempt.application?.status === "applied") return { status: "ready", scenarioId: String(scenario._id) };
  if (!scenario && attempt.application?.status === "applied") restart();
  if (scenario) {
    await markExecutionApplied({ attemptId: id, entityType: "scenario", entityId: scenario._id, resultSnapshot: scenario });
    return { status: "ready", scenarioId: String(scenario._id) };
  }
  if (Date.now() - new Date(attempt.completedAt).getTime() < 60_000) return { status: "pending" };
  return finish(attempt, generateAnalysis);
}

export async function createWaspasLabScenario({ issueId, userId, body, httpClient = axios,
  decisionModelsServiceBaseUrl = process.env.DECISION_MODELS_SERVICE_BASE_URL || "http://localhost:7000",
  generateAnalysis = tryGenerateFinishedIssueExecutionAnalysis }) {
  const input = parseWaspasScenario(body), lab = input.waspasScenario;
  const base = await loadWaspasExperiment({ issueId, userId });
  if (!sameId(base.issue.model, input.targetModelId)) conflict("The scenario model does not match the issue.");
  assertBaseToken(base.token, lab.base);
  const variant = resolveWaspasExperiment(base, lab.input);
  if (variant.hash !== lab.hash) conflict("The configuration does not match the confirmed variant.");
  const expected = verifyWaspasConfirmation(lab.confirmationToken, { base, variant, userId });
  const attemptId = idFor(["dss2-waspas-scenario-attempt-v1", base.issueId, String(userId), lab.requestId.toLowerCase()]);
  const scenarioId = idFor(["dss2-waspas-scenario-v1", attemptId]);
  const fingerprint = digest([base.issueId, String(userId), base.token.modelId, input.scenarioName,
    input.scenarioDescription, base.token, variant.hash, variant.weights, variant.lambda]);
  if (await IssueExecutionAttempt.exists({ _id: attemptId, issue: base.issue._id, scope: "scenario", actorType: "user", actorUser: userId })) return replay(attemptId, fingerprint, base.issue, userId, generateAnalysis);
  const execution = executionInput(base, variant);
  const modelContext = { modelId: base.issue.model, modelName: base.officialAttempt.modelContext.modelName ?? null,
    apiModelKey: "waspas", apiEndpointPath: PATH, serviceBaseUrl: decisionModelsServiceBaseUrl,
    evaluationStructureKey: "alternativeCriteriaMatrix", modelKind: "scenario",
    labScenario: { version: 1, strategy: "waspas", fingerprint, scenarioId, requestId: lab.requestId,
      base: base.token, hash: variant.hash, weights: variant.weights, lambda: variant.lambda,
      phase: base.officialStage.consensusPhase, name: input.scenarioName, description: input.scenarioDescription } };
  const attemptInput = { _id: attemptId, issue: base.issue._id, scope: "scenario", actorType: "user", actorUser: userId,
    correlationId: attemptId, evaluationStage: "alternativeEvaluation", issueStage: "finished",
    consensusPhase: base.officialStage.consensusPhase, modelContext };
  let attempt;
  try {
    const tracked = await executeTrackedDecisionModelRequest({ attemptInput, apiEndpointPath: PATH,
      requestPayload: { version: 1, evidence: base.evidence, variant }, executionInput: execution,
      transportOptions: { timeout: 120000, maxRedirects: 0, maxBodyLength: 4 * 1024 * 1024, maxContentLength: 4 * 1024 * 1024 },
      decisionModelsServiceBaseUrl, httpClient, errorMessage: "WASPAS scenario calculation failed",
      normalize: data => normalizeWaspasScenario(data, base, variant, expected) });
    attempt = tracked.attempt;
  } catch (error) {
    if (error?.code === 11000) return replay(attemptId, fingerprint, base.issue, userId, generateAnalysis);
    throw error;
  }
  return finish(attempt, generateAnalysis);
}
