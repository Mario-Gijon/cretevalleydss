import axios from "axios";
import { createHash } from "node:crypto";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { IssueScenario } from "../../../models/IssueScenarios.js";
import { createConflictError } from "../../../utils/common/errors.js";
import { sameId } from "../../../utils/common/ids.js";
import { loadPrivateWeights, resolvePrivateWeights, privateWeightsExecutionInput, normalizePrivateWeightsResult,
  privateConfirmationOutcome, PRIVATE_WEIGHTS_TRANSPORT } from "../experimentalLab/privateWeightsService.js";
import { privateWeightAdapter } from "../experimentalLab/privateWeightModelRegistry.js";
import { verifySaveConfirmation, assertConfirmationOutcome, assertConfirmationCurrent } from "../experimentalLab/saveConfirmationContract.js";
import { assertBaseToken } from "../experimentalLab/weightContract.js";
import { executeTrackedDecisionModelRequest, expireTrackedDecisionModelRequest, markExecutionApplied,
  markExecutionApplicationFailed } from "../modelExecution/executionEvidence.js";
import { tryGenerateFinishedIssueExecutionAnalysis } from "../resultsAnalysis/index.js";
import { persistScenarioRuns } from "./persistScenarioRuns.js";
import { parseLabScenario } from "./createLabIssueScenario.js";

const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const idFor = value => digest(value).slice(0, 24);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const conflict = () => { throw createConflictError("This request conflicts with an existing save.", { code: "LAB_SCENARIO_CONFLICT" }); };
const restart = () => { throw createConflictError("Start a new save request.", { code: "LAB_SCENARIO_RESTART" }); };

function checkResult(model, attempt, base, vector, confirmation) {
  const result = normalizePrivateWeightsResult(model, attempt.normalizedResult, base, vector);
  assertConfirmationOutcome(privateConfirmationOutcome(model, result), confirmation.outcomeDigest);
}

function checkMetadata(model, attempt, base, vector, confirmation) {
  const meta = attempt.modelContext?.labScenario, adapter = privateWeightAdapter(model);
  if (attempt.modelContext?.apiModelKey !== model || attempt.request?.apiEndpointPath !== adapter.path
    || meta?.version !== 1 || meta.strategy !== model || meta.hash !== vector.hash
    || !same(meta.base, base.token) || !same(meta.weights, vector.weights)
    || meta.phase !== base.officialStage.consensusPhase
    || meta.scenarioId !== idFor([`dss2-${model}-scenario-v1`, String(attempt._id)])
    || meta.confirmation?.outcomeDigest !== confirmation.outcomeDigest
    || meta.confirmation?.snapshotDigest !== confirmation.snapshotDigest) conflict();
  return meta;
}

async function finish(model, attempt, { generateAnalysis, vector, confirmation }) {
  const meta = attempt.modelContext.labScenario, adapter = privateWeightAdapter(model);
  try {
    const current = await loadPrivateWeights(model, { issueId: attempt.issue, userId: attempt.actorUser });
    checkMetadata(model, attempt, current, vector, confirmation);
    assertBaseToken(current.token, meta.base);
    assertConfirmationCurrent(current, meta.confirmation);
    if (!same(attempt.request.executionInput, privateWeightsExecutionInput(current, vector))) conflict();
    checkResult(model, attempt, current, vector, meta.confirmation);
  } catch (error) {
    await markExecutionApplicationFailed({ attemptId: attempt._id, error });
    throw error;
  }
  const input = attempt.request.executionInput;
  const scenario = await persistScenarioRuns({
    actorId: attempt.actorUser,
    fields: { _id: meta.scenarioId, issue: attempt.issue, createdBy: attempt.actorUser,
      targetModel: meta.base.modelId, name: meta.name, description: meta.description,
      config: { parameterOverrides: { weights: input.modelParameters.weights },
        experimentalLab: { version: 1, strategy: model, base: meta.base, hash: meta.hash,
          weights: meta.weights, requestId: meta.requestId, source: { kind: "dms" } } } },
    runs: [{ context: { evaluationPhase: meta.phase, stageResultId: meta.base.stageResultId, domainType: "numeric" },
      requestSnapshot: input, standardResult: attempt.normalizedResult, rawOutput: attempt.normalizedResult.rawOutput,
      modelExecution: { kind: "decisionModelsService", structureKey: "alternativeCriteriaMatrix", apiModelKey: model,
        apiEndpointPath: adapter.path, executionAttemptId: String(attempt._id), startedAt: attempt.startedAt,
        completedAt: attempt.completedAt, durationMs: attempt.durationMs },
      executionAttempt: attempt, provenance: { version: 1, strategy: model, base: meta.base, hash: meta.hash } }],
  });
  await generateAnalysis({ issueId: attempt.issue, userId: attempt.actorUser, executionKey: String(scenario._id) }).catch(() => null);
  return { status: "ready", scenarioId: String(scenario._id) };
}

async function replay(model, id, fingerprint, { issueId, userId, base, vector, confirmation, generateAnalysis }) {
  const attempt = await IssueExecutionAttempt.findOne({ _id: id, issue: issueId, scope: "scenario",
    actorType: "user", actorUser: userId }).lean();
  const meta = attempt?.modelContext?.labScenario;
  if (!attempt || attempt.modelContext.apiModelKey !== model || meta?.strategy !== model || meta.fingerprint !== fingerprint) conflict();
  if (attempt.status === "failed" || attempt.application?.status === "failed") restart();
  if (attempt.status === "running") {
    if (Date.now() - new Date(attempt.startedAt).getTime() < 180000) return { status: "pending" };
    if (await expireTrackedDecisionModelRequest(attempt)) restart();
    return replay(model, id, fingerprint, { issueId, userId, base, vector, confirmation, generateAnalysis });
  }
  if (attempt.status !== "succeeded") restart();
  checkMetadata(model, attempt, base, vector, confirmation);
  if (!same(attempt.request?.executionInput, privateWeightsExecutionInput(base, vector))) conflict();
  checkResult(model, attempt, base, vector, confirmation);
  const scenario = await IssueScenario.findOne({ _id: meta.scenarioId, issue: issueId, createdBy: userId }).lean();
  if (scenario) {
    const phase = scenario.phaseResults?.[0];
    if (scenario.phaseResults.length !== 1 || String(scenario.targetModel) !== base.token.modelId
      || scenario.name !== meta.name || scenario.description !== meta.description
      || String(phase?.execution?.attemptId) !== String(id)
      || String(phase?.source?.stageResult) !== base.token.stageResultId
      || scenario.config?.experimentalLab?.strategy !== model
      || !same(scenario.config.experimentalLab.base, base.token)
      || scenario.config.experimentalLab.hash !== vector.hash
      || !same(scenario.config.experimentalLab.weights, vector.weights)
      || !same(scenario.config.parameterOverrides?.weights, attempt.request.executionInput.modelParameters.weights)
      || !same(phase?.requestSnapshot, attempt.request.executionInput)
      || !same(phase?.result?.standardResult, attempt.normalizedResult)
      || !same(phase?.result?.rawOutput, attempt.normalizedResult.rawOutput)) conflict();
    if (attempt.application?.status === "applied") {
      const snapshot = attempt.application.resultSnapshot;
      if (attempt.application.entityType !== "scenario" || String(attempt.application.entityId) !== String(scenario._id)
        || String(snapshot?._id) !== String(scenario._id) || String(snapshot?.createdBy) !== String(userId)
        || !same(snapshot?.phaseResults?.[0]?.result?.standardResult, attempt.normalizedResult)) conflict();
      return { status: "ready", scenarioId: String(scenario._id) };
    }
    await markExecutionApplied({ attemptId: id, entityType: "scenario", entityId: scenario._id, resultSnapshot: scenario });
    return { status: "ready", scenarioId: String(scenario._id) };
  }
  if (attempt.application?.status === "applied") restart();
  if (Date.now() - new Date(attempt.completedAt).getTime() < 60000) return { status: "pending" };
  return finish(model, attempt, { generateAnalysis, vector, confirmation });
}

export async function createPrivateWeightScenario(model, { issueId, userId, body, httpClient = axios,
  decisionModelsServiceBaseUrl = process.env.DECISION_MODELS_SERVICE_BASE_URL || "http://localhost:7000",
  generateAnalysis = tryGenerateFinishedIssueExecutionAnalysis }) {
  const adapter = privateWeightAdapter(model);
  const base = await loadPrivateWeights(model, { issueId, userId });
  // EDAS retains its published request shape. New routes take the model only
  // from the server and reject a client-supplied model identifier.
  const input = parseLabScenario(body, adapter.includeModelId ? {} : { officialModelId: base.token.modelId });
  const lab = input.experimentalLab;
  if (!sameId(base.issue.model, input.targetModelId)) conflict();
  assertBaseToken(base.token, lab.base);
  const vector = resolvePrivateWeights(model, base, lab.input);
  if (vector.hash !== lab.hash) conflict();
  const confirmation = verifySaveConfirmation(lab.confirmationToken, { issue: base.issue, base, userId, vector, version: lab.version });
  const attemptId = idFor([`dss2-${model}-scenario-attempt-v1`, base.issueId, String(userId), lab.requestId.toLowerCase()]);
  const scenarioId = idFor([`dss2-${model}-scenario-v1`, attemptId]);
  const fingerprint = digest([base.issueId, String(userId), base.token, input.scenarioName, input.scenarioDescription,
    vector.hash, vector.weights, confirmation.outcomeDigest, confirmation.snapshotDigest]);
  const deps = { issueId: base.issue._id, userId, base, vector, confirmation, generateAnalysis };
  if (await IssueExecutionAttempt.exists({ _id: attemptId, issue: base.issue._id, scope: "scenario", actorType: "user", actorUser: userId }))
    return replay(model, attemptId, fingerprint, deps);
  const execution = privateWeightsExecutionInput(base, vector);
  const modelContext = { modelId: base.issue.model, modelName: base.officialAttempt.modelContext.modelName ?? null,
    apiModelKey: model, apiEndpointPath: adapter.path, serviceBaseUrl: decisionModelsServiceBaseUrl,
    evaluationStructureKey: "alternativeCriteriaMatrix", modelKind: "scenario",
    labScenario: { version: 1, strategy: model, fingerprint, confirmation, scenarioId, requestId: lab.requestId,
      base: base.token, hash: vector.hash, weights: vector.weights, phase: base.officialStage.consensusPhase,
      name: input.scenarioName, description: input.scenarioDescription } };
  const attemptInput = { _id: attemptId, issue: base.issue._id, scope: "scenario", actorType: "user", actorUser: userId,
    correlationId: attemptId, evaluationStage: "alternativeEvaluation", issueStage: "finished",
    consensusPhase: base.officialStage.consensusPhase, modelContext };
  let attempt;
  try {
    const tracked = await executeTrackedDecisionModelRequest({ attemptInput, apiEndpointPath: adapter.path,
      requestPayload: execution, executionInput: execution, transportOptions: PRIVATE_WEIGHTS_TRANSPORT,
      decisionModelsServiceBaseUrl, httpClient, errorMessage: `${model.toUpperCase()} scenario calculation failed`,
      normalize: data => {
        const result = normalizePrivateWeightsResult(model, data, base, vector);
        assertConfirmationOutcome(privateConfirmationOutcome(model, result), confirmation.outcomeDigest);
        return result;
      } });
    attempt = tracked.attempt;
  } catch (error) {
    if (error?.code === 11000) return replay(model, attemptId, fingerprint, deps);
    throw error;
  }
  return finish(model, attempt, deps);
}
