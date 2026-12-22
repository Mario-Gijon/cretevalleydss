import { createHash } from "node:crypto";
import axios from "axios";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { IssueScenario } from "../../../models/IssueScenarios.js";
import { AppError, createBadRequestError, createConflictError } from "../../../utils/common/errors.js";
import { sameId } from "../../../utils/common/ids.js";
import { assertUserCanAccessIssue, getIssueByIdOrThrow } from "../shared/queries.js";
import { loadOfficialLabBase, officialLabEntries } from "../experimentalLab/experimentalLabService.js";
import { requireSaveCapability, verifySaveConfirmation, assertConfirmationOutcome, assertConfirmationCurrent } from "../experimentalLab/saveConfirmationContract.js";
import { readLab } from "../experimentalLab/labRepository.js";
import { assertBaseToken, resolveLabVector, toEvidenceOrder, validateOutcome } from "../experimentalLab/weightContract.js";
import { executeTrackedDecisionModelRequest, expireTrackedDecisionModelRequest, recordReusedDecisionModelResult, markExecutionApplied, markExecutionApplicationFailed } from "../modelExecution/executionEvidence.js";
import { normalizeModelExecutionResult } from "../modelExecution/normalizeModelExecutionResult.js";
import { tryGenerateFinishedIssueExecutionAnalysis } from "../resultsAnalysis/index.js";
import { persistScenarioRuns } from "./persistScenarioRuns.js";
import { assertVikorWeightsEnabled, authorizedVikorBase, VIKOR_STRATEGY_PATH } from "../experimentalLab/vikorStrategyService.js";
import { normalizeVikorStrategyResult, normalizeVikorWeightsResult, resolveVikorStrategy,
  resolveVikorWeightsStrategy, verifyVikorPreview, vikorDigest } from "../experimentalLab/vikorStrategyContract.js";

const PATH = "/experimental-lab/topsis/scenario";
const clone = (value) => JSON.parse(JSON.stringify(value));
const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const idFor = (value) => digest(value).slice(0, 24);
const record = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const keys = (value, names) => record(value) && Object.keys(value).length === names.length
  && names.every((name) => Object.hasOwn(value, name));
const invalid = (message) => { throw createBadRequestError(message, { code: "LAB_SCENARIO_INVALID" }); };
const conflict = (message) => { throw createConflictError(message, { code: "LAB_SCENARIO_CONFLICT" }); };
const restart = () => { throw createConflictError("This save failed or expired. Start a new save request.", { code: "LAB_SCENARIO_RESTART" }); };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseLabScenario(body, { officialModelId } = {}) {
  if (officialModelId !== undefined) {
    if (!keys(body, ["scenarioName", "scenarioDescription", "experimentalLab"])) invalid("Invalid private Lab scenario request.");
    body = { ...body, targetModelId: String(officialModelId) };
  }
  if (!keys(body, ["targetModelId", "scenarioName", "scenarioDescription", "experimentalLab"])
    || typeof body.targetModelId !== "string" || !/^[a-f\d]{24}$/i.test(body.targetModelId)
    || typeof body.scenarioName !== "string" || !body.scenarioName.trim() || body.scenarioName.trim().length > 120
    || typeof body.scenarioDescription !== "string" || body.scenarioDescription.trim().length > 320) {
    invalid("A model, name (1–120 characters) and description (up to 320 characters) are required.");
  }
  const lab = body.experimentalLab;
  if (!keys(lab, ["version", "base", "input", "hash", "requestId", "confirmationToken"]) || lab.version !== 1
    || !keys(lab.base, ["version", "stageResultId", "executionAttemptId", "modelId", "snapshotHash"])
    || typeof lab.hash !== "string" || !/^[a-f\d]{64}$/.test(lab.hash)
    || typeof lab.requestId !== "string" || !uuid.test(lab.requestId)
    || typeof lab.confirmationToken !== "string" || lab.confirmationToken.length > 1024
    || !keys(lab.input, ["weights"])) invalid("Invalid Experimental Lab scenario request.");
  return { ...body, scenarioName: body.scenarioName.trim(), scenarioDescription: body.scenarioDescription.trim() };
}

// The DMS calculates the full evidence from the official matrix. The client
// supplies only the token, vector and hash.
export function normalizeLabScenarioResult(data, base, vector) {
  const raw = data?.rawOutput, evidence = raw?.numericEvidence;
  const expectedWeights = vector.hash === base.vector.hash ? base.evidence.base.weights : toEvidenceOrder(base, vector);
  if (data?.version !== 1 || data.hash !== vector.hash || evidence?.version !== 1
    || !keys(evidence.base, ["alternativeIds", "criterionIds", "directions", "weights", "matrix"])
    || ["alternativeIds", "criterionIds", "directions", "matrix"].some((key) =>
      JSON.stringify(evidence.base[key]) !== JSON.stringify(base.evidence.base[key]))
    || JSON.stringify(evidence.base.weights) !== JSON.stringify(expectedWeights)
    || JSON.stringify(raw.collective_matrix) !== JSON.stringify(base.evidence.base.matrix)
    || JSON.stringify(raw.collective_scores) !== JSON.stringify(evidence.scores)
    || JSON.stringify(raw.collective_ranking) !== JSON.stringify(evidence.ranking)
    || JSON.stringify(raw.ranks) !== JSON.stringify(evidence.ranks)
    || raw.discriminates !== evidence.discriminates) {
    throw new AppError("Invalid TOPSIS scenario evidence.", { statusCode: 503, code: "LAB_EVIDENCE_INVALID" });
  }
  validateOutcome(evidence, base.alternativeIds.length);
  const rows = base.alternativeIds.length, cols = base.criterionIds.length;
  const numbers = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
  if (!Array.isArray(evidence.weightedMatrix) || evidence.weightedMatrix.length !== rows
    || !evidence.weightedMatrix.every((row) => numbers(row, cols))
    || !numbers(evidence.positiveIdeal, cols) || !numbers(evidence.negativeIdeal, cols)
    || !numbers(evidence.positiveDistances, rows) || !numbers(evidence.negativeDistances, rows)) {
    throw new AppError("Incomplete TOPSIS scenario evidence.", { statusCode: 503, code: "LAB_EVIDENCE_INVALID" });
  }
  const original = base.officialAttempt.normalizedResult;
  const alternatives = base.officialAttempt.request.body.context.alternatives;
  const names = new Map(alternatives.map((a) => [a.id, a.name]));
  const rawOutput = { ...clone(raw), plots_graphic: clone(original.rawOutput.plots_graphic ?? {}) };
  const standard = {
    ...clone(original), rawOutput,
    rankedAlternatives: evidence.ranking.map((i) => ({
      alternativeId: base.alternativeIds[i], name: names.get(base.alternativeIds[i]),
      score: evidence.scores[i], rank: evidence.ranks[i],
    })),
  };
  return normalizeModelExecutionResult({ result: standard, options: { allowTies: base.rankingMode === "competition" } });
}

function executionInput(base, vector) {
  const input = clone(base.officialAttempt.request.body);
  const weights = vector.hash === base.vector.hash
    ? Object.fromEntries(base.evidence.base.criterionIds.map((id, i) => [id, base.evidence.base.weights[i]]))
    : Object.fromEntries(base.criterionIds.map((id, i) => [id, vector.weights[i]]));
  input.modelParameters = { ...input.modelParameters, weights };
  if (Object.hasOwn(input.context, "weights")) input.context.weights = clone(weights);
  return input;
}

function sourceMatches(scenario, base, vector, input) {
  const lab = scenario?.config?.experimentalLab;
  const phase = scenario?.phaseResults?.[0];
  return lab?.version === 1 && lab.base && Object.keys(base.token).every((k) => lab.base[k] === base.token[k])
    && lab.hash === vector.hash && JSON.stringify(lab.weights) === JSON.stringify(vector.weights)
    && scenario.phaseResults.length === 1 && phase?.phase === base.officialStage.consensusPhase
    && String(phase.source?.stageResult) === base.token.stageResultId
    && JSON.stringify(phase.requestSnapshot) === JSON.stringify(input);
}

async function findReusableScenario(base, vector, input, userId) {
  const matches = await IssueScenario.find({
    issue: base.issueId, createdBy: userId, targetModel: base.token.modelId,
    "config.experimentalLab.version": 1, "config.experimentalLab.hash": vector.hash,
    "config.experimentalLab.base.snapshotHash": base.token.snapshotHash,
    "config.experimentalLab.base.executionAttemptId": base.token.executionAttemptId,
  }).lean();
  for (const scenario of matches) {
    if (!sourceMatches(scenario, base, vector, input)) continue;
    const phase = scenario.phaseResults[0];
    const attempt = await IssueExecutionAttempt.findOne({
      _id: phase.execution.attemptId, issue: base.issueId, scope: "scenario", actorType: "user", actorUser: userId, status: "succeeded",
      "application.status": "applied", "application.entityType": "scenario",
      "application.entityId": { $in: [scenario._id, String(scenario._id)] },
    }).lean();
    if (!attempt || JSON.stringify(attempt.normalizedResult) !== JSON.stringify(phase.result.standardResult)) continue;
    try {
      const raw = phase.result.rawOutput;
      normalizeLabScenarioResult({ version: 1, hash: vector.hash, rawOutput: raw }, base, vector);
    } catch { continue; }
    return { result: phase.result.standardResult, source: {
      kind: "scenario", scenarioId: String(scenario._id), executionAttemptId: String(attempt._id),
    } };
  }
  return null;
}

function modelExecution(attempt) {
  const model = attempt.modelContext;
  return {
    kind: attempt.request?.reuse ? "reusedResult" : "decisionModelsService",
    structureKey: model.evaluationStructureKey, apiModelKey: model.apiModelKey,
    apiEndpointPath: attempt.request?.apiEndpointPath ?? null,
    executionAttemptId: String(attempt._id), startedAt: attempt.startedAt,
    completedAt: attempt.completedAt, durationMs: attempt.durationMs,
    ...(attempt.request?.reuse ? { source: attempt.request.reuse } : {}),
  };
}

async function finishScenario(attempt, { generateAnalysis }) {
  const meta = attempt.modelContext.labScenario;
  const input = attempt.request.executionInput ?? attempt.request.body;
  const context = { evaluationPhase: meta.phase, stageResultId: meta.base.stageResultId, domainType: meta.domainType };
  try {
    const issue = await getIssueByIdOrThrow(attempt.issue);
    await assertUserCanAccessIssue({ issue, userId: attempt.actorUser });
    if (meta.version === 1 && requireSaveCapability(issue).modelKey !== "topsis") conflict("Unsupported Lab scenario.");
    const current = meta.strategy === "vikor"
      ? (await authorizedVikorBase({ issueId: attempt.issue, userId: attempt.actorUser })).base
      : await loadOfficialLabBase(issue);
    assertBaseToken(current.token, meta.base);
    if (meta.version === 1) {
      assertConfirmationCurrent(current, meta.confirmation);
      assertConfirmationOutcome(attempt.normalizedResult.rawOutput.numericEvidence, meta.confirmation.outcomeDigest);
    }
  } catch (error) {
    await markExecutionApplicationFailed({ attemptId: attempt._id, error });
    throw error;
  }
  const provenance = { version: meta.version, base: meta.base, hash: meta.hash, source: meta.source };
  const scenario = await persistScenarioRuns({
    actorId: attempt.actorUser,
    fields: { _id: meta.scenarioId, issue: attempt.issue, createdBy: attempt.actorUser,
      targetModel: meta.base.modelId, name: meta.name, description: meta.description,
      config: { parameterOverrides: { weights: clone(input.modelParameters.weights),
          ...(meta.strategy === "vikor" ? { v: meta.v } : {}) },
        experimentalLab: { version: meta.version, base: meta.base, hash: meta.hash,
          ...(meta.strategy === "vikor" ? { v: meta.v, ...(meta.version === 3 ? { weights: meta.weights } : {}) } : { weights: meta.weights }),
          requestId: meta.requestId, source: meta.source } } },
    runs: [{ context, requestSnapshot: input, standardResult: attempt.normalizedResult,
      rawOutput: attempt.normalizedResult.rawOutput, modelExecution: modelExecution(attempt),
      executionAttempt: attempt, provenance }],
  });
  await generateAnalysis({ issueId: attempt.issue, userId: attempt.actorUser, executionKey: String(scenario._id) }).catch(() => null);
  return { status: "ready", scenarioId: String(scenario._id) };
}

async function replay(attemptId, fingerprint, dependencies) {
  const attempt = await IssueExecutionAttempt.findOne({ _id: attemptId, issue: dependencies.issueId,
    scope: "scenario", actorType: "user", actorUser: dependencies.userId }).lean();
  if (!attempt || attempt.modelContext?.labScenario?.fingerprint !== fingerprint) conflict("Request ID was used for a different scenario.");
  if (attempt.status === "failed" || attempt.application?.status === "failed") restart();
  if (attempt.status === "running") {
    if (Date.now() - new Date(attempt.startedAt).getTime() < 180_000) return { status: "pending" };
    const expired = await expireTrackedDecisionModelRequest(attempt);
    if (expired) restart();
    return replay(attemptId, fingerprint, dependencies);
  }
  if (attempt.status !== "succeeded") conflict("This request cannot be replayed.");
  const meta = attempt.modelContext.labScenario;
  const scenario = await IssueScenario.findOne({ _id: meta.scenarioId, issue: attempt.issue, createdBy: attempt.actorUser }).lean();
  if (scenario && attempt.application?.status === "applied") return { status: "ready", scenarioId: String(scenario._id) };
  if (!scenario && attempt.application?.status === "applied") restart();
  // Allow the original request to finish. A completed attempt can also be
  // recovered after a process interruption without calling DMS again.
  if (!scenario && Date.now() - new Date(attempt.completedAt).getTime() < 60_000) return { status: "pending" };
  if (scenario) {
    await markExecutionApplied({ attemptId, entityType: "scenario", entityId: scenario._id, resultSnapshot: scenario });
    return { status: "ready", scenarioId: String(scenario._id) };
  }
  return finishScenario(attempt, dependencies);
}

export async function createLabIssueScenario({ issueId, userId, body,
  httpClient = axios, decisionModelsServiceBaseUrl = process.env.DECISION_MODELS_SERVICE_BASE_URL || "http://localhost:7000",
  generateAnalysis = tryGenerateFinishedIssueExecutionAnalysis }) {
  const input = parseLabScenario(body);
  const issue = await getIssueByIdOrThrow(issueId);
  await assertUserCanAccessIssue({ issue, userId });
  if (requireSaveCapability(issue).modelKey !== "topsis") conflict("Unsupported Lab scenario.");
  if (!sameId(issue.model, input.targetModelId)) {
    conflict("This issue does not support saving this Experimental Lab scenario.");
  }
  const base = await loadOfficialLabBase(issue);
  assertBaseToken(base.token, input.experimentalLab.base);
  const vector = resolveLabVector(base, input.experimentalLab.input);
  if (vector.hash !== input.experimentalLab.hash) conflict("The weight hash does not match the official vector.");
  const lab = await readLab(base);
  if (!lab || lab.contract !== "topsisNumericWeightsV1" || !["ready", "partial"].includes(lab.status)
    || officialLabEntries(base, lab).length < 2) conflict("Experimental Lab is unavailable.");
  const confirmation = verifySaveConfirmation(input.experimentalLab.confirmationToken, { issue, base, userId, vector, version: input.experimentalLab.version });
  const requestId = input.experimentalLab.requestId;
  const attemptId = idFor(["dss2-lab-scenario-attempt", String(issue._id), String(userId), requestId]);
  const scenarioId = idFor(["dss2-lab-scenario", attemptId]);
  const fingerprint = digest([String(issue._id), String(userId), input.targetModelId, input.scenarioName,
    input.scenarioDescription, base.token, vector.hash, vector.weights, confirmation.outcomeDigest, confirmation.snapshotDigest]);
  const prior = await IssueExecutionAttempt.findOne({ _id: attemptId, issue: issue._id, scope: "scenario", actorType: "user", actorUser: userId }).lean();
  const deps = { generateAnalysis, issueId: issue._id, userId };
  if (prior) return replay(attemptId, fingerprint, deps);

  const requestSnapshot = executionInput(base, vector);
  let reuse = vector.hash === base.vector.hash ? { result: clone(base.officialAttempt.normalizedResult), source: {
    kind: "official", stageResultId: base.token.stageResultId, executionAttemptId: base.token.executionAttemptId,
  } } : await findReusableScenario(base, vector, requestSnapshot, userId);
  const cached = reuse ? null : officialLabEntries(base, lab).find((e) => e.hash === vector.hash
    && JSON.stringify(e.weights) === JSON.stringify(vector.weights));
  const source = reuse?.source ?? { kind: "dms", ...(cached ? { verifiedLabSample: {
    version: 1, hash: vector.hash, snapshotHash: base.token.snapshotHash,
  } } : {}) };
  const modelContext = {
    modelId: issue.model, modelName: base.officialAttempt.modelContext.modelName ?? null,
    apiModelKey: issue.apiModelKey, apiEndpointPath: reuse ? null : PATH,
    evaluationStructureKey: issue.evaluationStructureKey, serviceBaseUrl: reuse ? null : decisionModelsServiceBaseUrl,
    modelKind: "scenario",
    labScenario: { version: 1, fingerprint, confirmation, scenarioId, requestId, base: base.token, hash: vector.hash,
      weights: vector.weights, phase: base.officialStage.consensusPhase, domainType: "numeric",
      name: input.scenarioName, description: input.scenarioDescription, source },
  };
  const attemptInput = { _id: attemptId, issue: issue._id, scope: "scenario", actorType: "user", actorUser: userId,
    correlationId: attemptId, evaluationStage: "alternativeEvaluation", issueStage: "finished",
    consensusPhase: base.officialStage.consensusPhase, modelContext };
  let attempt;
  try {
    if (reuse) {
      attempt = await recordReusedDecisionModelResult({ attemptInput, executionInput: requestSnapshot,
        result: reuse.result, source });
    } else {
      const weights = toEvidenceOrder(base, vector);
      const requestPayload = { evidence: base.evidence, rankingMode: base.rankingMode, variants: [{ hash: vector.hash, weights }] };
      const tracked = await executeTrackedDecisionModelRequest({
        attemptInput, apiEndpointPath: PATH, requestPayload, executionInput: requestSnapshot,
        transportOptions: { timeout: 120_000, maxRedirects: 0, maxBodyLength: 4 * 1024 * 1024,
          maxContentLength: 4 * 1024 * 1024 },
        decisionModelsServiceBaseUrl, httpClient, errorMessage: "TOPSIS scenario calculation failed",
        normalize: (data) => {
          const result = normalizeLabScenarioResult(data, base, vector);
          assertConfirmationOutcome(result.rawOutput.numericEvidence, confirmation.outcomeDigest);
          if (cached && (JSON.stringify(cached.ranking) !== JSON.stringify(data.rawOutput.numericEvidence.ranking)
            || cached.scores.some((score, i) => Math.abs(score - data.rawOutput.numericEvidence.scores[i]) > 1e-12))) {
            throw new AppError("Cached TOPSIS result conflicts with scenario evidence.", { statusCode: 503, code: "LAB_EVIDENCE_INVALID" });
          }
          return result;
        },
      });
      attempt = tracked.attempt;
    }
  } catch (error) {
    if (error?.code === 11000) return replay(attemptId, fingerprint, deps);
    throw error;
  }
  return finishScenario(attempt, deps);
}

// This route is reserved for the explicitly opened VIKOR preview. The ordinary
// scenario route and the TOPSIS contract remain unchanged.
export async function createVikorLabIssueScenario({ issueId, userId, body,
  httpClient = axios, decisionModelsServiceBaseUrl = process.env.DECISION_MODELS_SERVICE_BASE_URL || "http://localhost:7000",
  generateAnalysis = tryGenerateFinishedIssueExecutionAnalysis }) {
  if (!keys(body, ["targetModelId", "scenarioName", "scenarioDescription", "experimentalLab"])
    || typeof body.targetModelId !== "string" || !/^[a-f\d]{24}$/i.test(body.targetModelId)
    || typeof body.scenarioName !== "string" || !body.scenarioName.trim() || body.scenarioName.trim().length > 120
    || typeof body.scenarioDescription !== "string" || body.scenarioDescription.trim().length > 320) {
    invalid("A model, name (1–120 characters) and description (up to 320 characters) are required.");
  }
  const lab = body.experimentalLab;
  if (!keys(lab, ["version", "base", "input", "hash", "requestId", "previewToken"]) || ![2, 3].includes(lab.version)
    || !keys(lab.base, ["version", "stageResultId", "executionAttemptId", "modelId", "snapshotHash"])
    || typeof lab.hash !== "string" || !/^[a-f\d]{64}$/.test(lab.hash)
    || typeof lab.requestId !== "string" || !uuid.test(lab.requestId)
    || typeof lab.previewToken !== "string" || lab.previewToken.length > 1024) invalid("Invalid VIKOR scenario request.");
  const { issue, base } = await authorizedVikorBase({ issueId, userId });
  if (lab.version === 3) assertVikorWeightsEnabled(issue);
  if (!sameId(issue.model, body.targetModelId)) conflict("The scenario model does not match the issue.");
  assertBaseToken(base.token, lab.base);
  const strategy = lab.version === 3 ? resolveVikorWeightsStrategy(base, lab.input) : resolveVikorStrategy(base, lab.input);
  if (strategy.hash !== lab.hash) conflict("The strategy hash does not match the official snapshot.");
  const name = body.scenarioName.trim(), description = body.scenarioDescription.trim();
  const attemptId = idFor(["dss2-vikor-lab-scenario-attempt", String(issue._id), String(userId), lab.requestId]);
  const scenarioId = idFor(["dss2-vikor-lab-scenario", attemptId]);
  const fingerprint = digest([String(issue._id), String(userId), body.targetModelId, name, description, lab]);
  const deps = { generateAnalysis, issueId: issue._id, userId };
  const prior = await IssueExecutionAttempt.findOne({ _id: attemptId, issue: issue._id, scope: "scenario", actorType: "user", actorUser: userId }).lean();
  if (prior) {
    if (String(prior.issue) !== String(issue._id) || String(prior.actorUser) !== String(userId)
      || prior.scope !== "scenario" || prior.modelContext?.apiModelKey !== "vikor"
      || prior.modelContext?.labScenario?.version !== lab.version || prior.modelContext?.labScenario?.strategy !== "vikor") {
      conflict("Request ID was used for a different scenario.");
    }
    return replay(attemptId, fingerprint, deps);
  }
  const expected = verifyVikorPreview(lab.previewToken, { base, strategy, userId });
  const executionInput = clone(base.officialAttempt.request.body);
  executionInput.modelParameters.v = strategy.v;
  if (lab.version === 3) {
    const weights = Object.fromEntries(base.criterionIds.map((id, i) => [id, strategy.weights[i]]));
    executionInput.modelParameters.weights = weights;
    if (Object.hasOwn(executionInput.context, "weights")) executionInput.context.weights = clone(weights);
  }
  const source = { kind: "dms", verifiedPreview: { version: lab.version === 3 ? 2 : 1, hash: strategy.hash, snapshotHash: base.token.snapshotHash } };
  const path = lab.version === 3 ? "/experimental-lab/vikor/weights-scenario" : VIKOR_STRATEGY_PATH;
  const modelContext = {
    modelId: issue.model, modelName: base.officialAttempt.modelContext.modelName ?? null,
    apiModelKey: "vikor", apiEndpointPath: path,
    evaluationStructureKey: "alternativeCriteriaMatrix", serviceBaseUrl: decisionModelsServiceBaseUrl,
    modelKind: "scenario",
    labScenario: { version: lab.version, strategy: "vikor", fingerprint, scenarioId, requestId: lab.requestId,
      base: base.token, hash: strategy.hash, v: strategy.v, phase: base.officialStage.consensusPhase,
      ...(lab.version === 3 ? { weights: strategy.weights } : {}),
      domainType: "numeric", name, description, source },
  };
  const attemptInput = { _id: attemptId, issue: issue._id, scope: "scenario", actorType: "user", actorUser: userId,
    correlationId: attemptId, evaluationStage: "alternativeEvaluation", issueStage: "finished",
    consensusPhase: base.officialStage.consensusPhase, modelContext };
  let attempt;
  try {
    const tracked = await executeTrackedDecisionModelRequest({
      attemptInput, apiEndpointPath: path,
      requestPayload: { evidence: base.evidence, hash: strategy.hash, v: strategy.v,
        ...(lab.version === 3 ? { weights: strategy.weights } : {}) }, executionInput,
      transportOptions: { timeout: 120_000, maxRedirects: 0, maxBodyLength: 4 * 1024 * 1024,
        maxContentLength: 4 * 1024 * 1024 },
      decisionModelsServiceBaseUrl, httpClient, errorMessage: "VIKOR scenario calculation failed",
      normalize: (data) => {
        const result = lab.version === 3 ? normalizeVikorWeightsResult(data, base, strategy) : normalizeVikorStrategyResult(data, base, strategy);
        if (vikorDigest(result.rawOutput) !== expected) throw new AppError("The VIKOR preview no longer matches the calculation.", {
          statusCode: 409, code: "LAB_PREVIEW_STALE",
        });
        return result;
      },
    });
    attempt = tracked.attempt;
  } catch (error) {
    if (error?.code === 11000) return replay(attemptId, fingerprint, deps);
    throw error;
  }
  return finishScenario(attempt, deps);
}
