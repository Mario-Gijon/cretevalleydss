import { IssueResultsAnalysis } from "../../../models/IssueResultsAnalyses.js";
import { privateScenarioFilter, requireScenarioActor } from "../scenarios/privateScenarioAccess.js";
import { IssueScenario } from "../../../models/IssueScenarios.js";
import { readTopsisInterpretationSamples } from "../experimentalLab/experimentalLabService.js";
import { requestGenericIssueAnalysis } from "../../../services/modelApi/genericResultsAnalysisClient.js";
import { requestModelIssueAnalysis } from "../../../services/modelApi/modelResultsAnalysisClient.js";
import { createBadRequestError } from "../../../utils/common/errors.js";
import { isValidObjectIdLike } from "../../../utils/common/mongoose.js";
import { buildIssueHistoryDocument } from "../history/index.js";
import { assertUserCanAccessIssue, getIssueByIdOrThrow } from "../shared/queries.js";
import { buildAnalysisContext } from "./buildAnalysisContext.js";
import { projectExecutionAnalysisContext } from "./projectExecutionAnalysisContext.js";

const MAX_EXECUTIONS = 3;
const clone = (value) => JSON.parse(JSON.stringify(value));

const normalizeExecutionKeyOrThrow = (executionKey) => {
  if (typeof executionKey !== "string" || !executionKey.trim()) {
    throw createBadRequestError("executionKey is required", { field: "executionKey" });
  }
  return executionKey.trim();
};

const assertFinishedIssueAccess = async ({ issueId, userId, getIssue = getIssueByIdOrThrow }) => {
  const issue = await getIssue(issueId, { select: "ownerId active currentStage model apiModelKey consensusPhase experimentalLabCapability enableExperimentalLab", lean: true });
  await assertUserCanAccessIssue({ issue, userId, message: "You are not allowed to access this finished issue" });
  if (issue.active !== false || issue.currentStage !== "finished") {
    throw createBadRequestError("Generic analysis is only available for finished issues", { field: "issueId" });
  }
  return issue;
};

const resolveCurrentExecutionOrThrow = async ({ issue, userId, executionKey, scenarioModel = IssueScenario }) => {
  const key = normalizeExecutionKeyOrThrow(executionKey);
  if (key === "base") return { key, type: "base", scenarioId: null };
  if (!isValidObjectIdLike(key)) {
    throw createBadRequestError("Scenario execution is not available for this finished issue", { field: "executionKey" });
  }
  const scenario = await scenarioModel.findOne({ _id: key, ...privateScenarioFilter({ issueId: issue._id, userId }) }).select("_id").lean();
  if (!scenario) {
    throw createBadRequestError("Scenario execution is not available for this finished issue", { field: "executionKey" });
  }
  return { key, type: "scenario", scenarioId: String(scenario._id) };
};

export const serializePersistedExecutionAnalysis = (entry) => ({
  executionKey: entry.executionKey,
  executionType: entry.executionType,
  scenarioId: entry.scenario ? String(entry.scenario) : null,
  genericAnalysis: clone(entry.genericAnalysis),
  ...(entry.stageAnalyses ? { stageAnalyses: clone(entry.stageAnalyses) } : {}),
  generatedAt: entry.generatedAt instanceof Date ? entry.generatedAt.toISOString() : entry.generatedAt,
});

const resolveAlternativeEvaluationApiModelKeyOrThrow = (analysisContext) => {
  const keys = [...new Set((analysisContext?.rounds || []).map((round) => round?.selectedExecution?.modelContext?.apiModelKey).filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim()))];
  if (keys.length !== 1) {
    throw createBadRequestError("Projected alternativeEvaluation execution evidence must contain exactly one apiModelKey", { field: "analysisContext.rounds", details: { apiModelKeys: keys } });
  }
  return keys[0];
};

const criteriaWeightingAnalysisContext = (analysisContext) => {
  const execution = analysisContext?.stageExecutions?.criteriaWeighting;
  if (!execution?.selectedExecution) return null;
  return {
    ...clone(analysisContext),
    rounds: [{
      phase: execution.phase,
      selectedExecution: clone(execution.selectedExecution),
      executionAttempts: clone(execution.executionAttempts),
      evidenceRefs: clone(execution.evidenceRefs),
    }],
  };
};

const resolveCriteriaWeightingApiModelKeyOrThrow = (analysisContext) => {
  const apiModelKey = analysisContext?.stageExecutions?.criteriaWeighting?.selectedExecution?.modelContext?.apiModelKey;
  if (typeof apiModelKey !== "string" || !apiModelKey.trim()) {
    throw createBadRequestError("Projected criteriaWeighting execution evidence must contain an apiModelKey", { field: "analysisContext.stageExecutions.criteriaWeighting.selectedExecution.modelContext.apiModelKey" });
  }
  return apiModelKey.trim();
};

const generateAndReplace = async ({
  issue,
  descriptor,
  userId,
  getIssue = getIssueByIdOrThrow,
  scenarioModel = IssueScenario,
  analysisModel = IssueResultsAnalysis,
  historyBuilder = buildIssueHistoryDocument,
  analysisContextBuilder = buildAnalysisContext,
  executionProjector = projectExecutionAnalysisContext,
  requestAnalysis = requestGenericIssueAnalysis,
  requestModelAnalysis = requestModelIssueAnalysis,
  readTopsisSamples = readTopsisInterpretationSamples,
  now = () => new Date(),
}) => {
  const history = await historyBuilder({ issueId: issue._id, ...(descriptor.type === "scenario" ? { scenarioActorId: userId, scenarioId: descriptor.scenarioId } : {}) });
  const context = analysisContextBuilder(history);
  const projected = executionProjector({ analysisContext: context, executionKey: descriptor.key });
  const genericAnalysis = await requestAnalysis({ analysisContext: projected.analysisContext });
  const criteriaContext = criteriaWeightingAnalysisContext(projected.analysisContext);
  const criteriaApiModelKey = criteriaContext ? resolveCriteriaWeightingApiModelKeyOrThrow(projected.analysisContext) : null;
  const criteriaAnalysis = criteriaContext ? await requestModelAnalysis({ apiModelKey: criteriaApiModelKey, analysisContext: criteriaContext }) : null;
  const apiModelKey = resolveAlternativeEvaluationApiModelKeyOrThrow(projected.analysisContext);
  if (apiModelKey === "topsis") {
    const execution = projected.analysisContext.rounds
      .reduce((latest, round) => !latest || round.phase > latest.phase ? round : latest, null)?.selectedExecution;
    if (execution) {
      execution.interpretationEvidence = {
        executionType: descriptor.type,
        sensitivity: descriptor.type === "base"
          ? await readTopsisSamples(issue, execution).catch(() => null)
          : null,
      };
    }
  }
  const modelAnalysis = await requestModelAnalysis({ apiModelKey, analysisContext: projected.analysisContext });
  const stageAnalyses = {
    ...(criteriaContext ? { criteriaWeighting: { apiModelKey: criteriaApiModelKey, analysis: clone(criteriaAnalysis) } } : {}),
    alternativeEvaluation: { apiModelKey, analysis: clone(modelAnalysis) },
  };
  // Authorization may have changed while the analysis service was running.
  const currentIssue = await assertFinishedIssueAccess({ issueId: issue._id, userId, getIssue });
  if (descriptor.type === "scenario") {
    await resolveCurrentExecutionOrThrow({ issue: currentIssue, userId, executionKey: descriptor.key, scenarioModel });
  }
  const generatedAt = now();
  const entry = await analysisModel.findOneAndUpdate(
    { issue: issue._id, executionKey: descriptor.key, executionType: descriptor.type, scenario: descriptor.scenarioId,
      ...(descriptor.type === "scenario" ? { $or: [{ scenarioOwner: userId }, { scenarioOwner: null }] } : {}) },
    {
      $set: {
        issue: issue._id,
        executionKey: descriptor.key,
        executionType: descriptor.type,
        scenario: descriptor.scenarioId,
        scenarioOwner: descriptor.type === "scenario" ? userId : null,
        privacyVersion: descriptor.type === "scenario" ? 1 : null,
        genericAnalysis: clone(genericAnalysis),
        stageAnalyses,
        generatedAt,
      },
    },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
  ).lean();
  return serializePersistedExecutionAnalysis(entry);
};

export const getOrGenerateFinishedIssueExecutionAnalysis = async ({
  issueId,
  userId,
  executionKey = "base",
  force = false,
  analysisModel = IssueResultsAnalysis,
  scenarioModel = IssueScenario,
  getIssue = getIssueByIdOrThrow,
  historyBuilder = buildIssueHistoryDocument,
  analysisContextBuilder = buildAnalysisContext,
  executionProjector = projectExecutionAnalysisContext,
  requestAnalysis = requestGenericIssueAnalysis,
  requestModelAnalysis = requestModelIssueAnalysis,
  readTopsisSamples,
  now,
}) => {
  const issue = await assertFinishedIssueAccess({ issueId, userId, getIssue });
  const descriptor = await resolveCurrentExecutionOrThrow({ issue, userId, executionKey, scenarioModel });
  if (!force) {
    const existing = await analysisModel.findOne({ issue: issue._id, executionKey: descriptor.key,
      executionType: descriptor.type, scenario: descriptor.scenarioId,
      ...(descriptor.type === "scenario" ? { scenarioOwner: requireScenarioActor(userId), privacyVersion: 1 } : {}) }).lean();
    if (existing) return serializePersistedExecutionAnalysis(existing);
  }
  return generateAndReplace({ issue, descriptor, userId, getIssue, scenarioModel, analysisModel, historyBuilder, analysisContextBuilder, executionProjector, requestAnalysis, requestModelAnalysis, readTopsisSamples, now });
};

export const reloadFinishedIssueExecutionAnalyses = async ({ issueId, userId, executionKeys, ...dependencies }) => {
  if (!Array.isArray(executionKeys) || executionKeys.length < 1 || executionKeys.length > MAX_EXECUTIONS) {
    throw createBadRequestError(`executionKeys must contain between 1 and ${MAX_EXECUTIONS} entries`, { field: "executionKeys" });
  }
  const keys = executionKeys.map(normalizeExecutionKeyOrThrow);
  if (new Set(keys).size !== keys.length) {
    throw createBadRequestError("executionKeys must not contain duplicates", { field: "executionKeys" });
  }
  // Validate the entire comparison before starting any generation or writes.
  const issue = await assertFinishedIssueAccess({ issueId, userId, getIssue: dependencies.getIssue });
  await Promise.all(keys.map((executionKey) => resolveCurrentExecutionOrThrow({
    issue, userId, executionKey, scenarioModel: dependencies.scenarioModel,
  })));
  return Promise.all(keys.map((executionKey) => getOrGenerateFinishedIssueExecutionAnalysis({ issueId, userId, executionKey, force: true, ...dependencies })));
};

export const tryGenerateFinishedIssueExecutionAnalysis = async (input) => {
  try {
    return await getOrGenerateFinishedIssueExecutionAnalysis({ ...input, force: false });
  } catch {
    return null;
  }
};

export const listPersistedIssueExecutionAnalyses = async ({ issueId, userId, analysisModel = IssueResultsAnalysis }) => {
  const issue = await assertFinishedIssueAccess({ issueId, userId });
  const actor = requireScenarioActor(userId);
  const ids = await IssueScenario.find(privateScenarioFilter({ issueId: issue._id, userId: actor })).distinct("_id");
  const entries = await analysisModel.find({ issue: issue._id, $or: [
    { executionKey: "base", executionType: "base", scenario: null },
    { executionType: "scenario", scenario: { $in: ids }, scenarioOwner: actor, privacyVersion: 1 },
  ] }).sort({ executionKey: 1 }).lean();
  return entries.filter((entry) => entry.executionType === "base" || entry.executionKey === String(entry.scenario))
    .map(serializePersistedExecutionAnalysis);
};
