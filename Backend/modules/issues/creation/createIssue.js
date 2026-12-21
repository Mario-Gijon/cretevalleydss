import { remapPrometheeViParameters } from "./remapPrometheeViParameters.js";
import { Issue } from "../../../models/Issues.js";
import { normalizeCreateIssueInput } from "./normalizeCreateIssueInput.js";
import { loadCreateIssueActorsAndModel } from "./loadCreateIssueData.js";
import {
  resolveExpressionDomainConfigByLeafCriteriaOrThrow,
  loadAccessibleExpressionDomains,
} from "../../expressionDomains/resolveIssueDomainAssignments.js";
import { createIssueParticipationsAndNotifications } from "./createIssueParticipants.js";
import {
  createCriteriaRecursively,
  createIssueAlternatives,
} from "./createIssueDocuments.js";
import {
  EVALUATION_STAGES,
  getEvaluationStructureOrThrow,
} from "../../decisionPlugins/evaluations/index.js";
import {
  resolveIssueConsensusConfigOrThrow,
  resolveIssueSimulationConfigOrThrow,
  resolveExperimentalLabConfigOrThrow,
} from "./resolveIssueCreationOptions.js";
import {
  remapCriteriaWeightIdsToMongoCriteriaOrThrow,
  resolveDeferredCriteriaWeightingAfterPersistenceOrThrow,
  resolveCriteriaWeightingConfigOrThrow,
  resolveFuzzyCriteriaWeightValueCountOrThrow,
} from "./initialCriteriaWeights/index.js";
import {
  createBadRequestError,
  createConflictError,
  AppError,
} from "../../../utils/common/errors.js";
import axios from "axios";
import { resolveGisIssueSourcesOrThrow } from "../../gisIntegration/resolveGisIssueSources.js";
import { resolveGisObjectiveCellCompatibility } from "../../gisIntegration/resolveGisObjectiveCellCompatibility.js";
import {
  assertObjectiveCriteriaReadyOrThrow, resolveObjectiveCriterionContract, modelCompatibility,
} from "../../gisIntegration/resolveObjectiveCriterionContract.js";
import { collectDecisionInputLeaves } from "./decisionInputContract.js";
import {
  buildIssueCreationDocument,
} from "./buildIssueDocument.js";
import { applyInitialCriteriaWeightsToIssue } from "./initialCriteriaWeights/applyInitialCriteriaWeights.js";
import {
  assignIssueExpressionDomainSnapshotsOrThrow,
} from "../../expressionDomains/assignIssueDomainSnapshots.js";
import { getOrderedLeafCriterionNamesFromInputOrThrow } from "./getOrderedLeafCriterionNamesFromInput.js";
import { getOrderedParentCriteriaFromInputOrThrow } from "../evaluations/criteriaWeightingStructureData.js";
import {
  validateAndNormalizeExpertWeightsOrThrow,
} from "../shared/expertWeights.js";
import {
  createIssueEventOperationMetadata,
  ISSUE_EVENT_TYPES,
  snapshotIssueLifecycle,
  writeCriteriaWeightsChanged,
  writeConsensusEvent,
  writeIssueEvent,
} from "../events/index.js";
import { writeIssueStateSnapshot } from "../stateSnapshots/issueStateSnapshot.js";

const assertIssueNameAvailableOrThrow = async ({
  issueName,
  session = null,
}) => {
  const existingIssue = await Issue.findOne({ name: issueName }).session(session);

  if (existingIssue) {
    throw createConflictError("Issue name already exists", {
      field: "issueName",
    });
  }
};

export const prepareIssueCreation = async ({
  issueInfo,
  ownerUserId,
  decisionModelsServiceBaseUrl =
    process.env.DECISION_MODELS_SERVICE_BASE_URL || "http://localhost:7000",
  httpClient = axios,
  allowExperimentalDecisionInput = false,
}) => {
  const input = normalizeCreateIssueInput(issueInfo);
  // The public version 2 workflow is enabled explicitly per environment.
  if (input.inputContractVersion === 2 && allowExperimentalDecisionInput !== true
    && process.env.OBJECTIVE_DECISION_V2_ENABLED !== "true") {
    throw createBadRequestError("Decision input contract version 2 is not enabled for issue creation.", {
      code: "DECISION_INPUT_CONTRACT_DISABLED", field: "inputContractVersion",
    });
  }
  const verifiedGisSources = await resolveGisIssueSourcesOrThrow({ input, ownerUserId });

  await assertIssueNameAvailableOrThrow({
    issueName: input.issueName,
  });

  const {
    model,
    owner,
    expertByEmail,
    apiModelKey,
    apiEndpoint,
    evaluationStructureKey,
    supportsConsensus: modelSupportsConsensus,
    supportsConsensusSimulation: modelSupportsConsensusSimulation,
    usesCriteriaWeights,
    usesExpertWeights,
    isMultiCriteria,
    requiresHomogeneousExpressionDomains,
    normalizedModelParameters,
  } = await loadCreateIssueActorsAndModel({
    ownerUserId,
    selectedModelId: input.selectedModelId,
    paramValues: input.paramValues,
    criteriaNodes: input.criteria,
    alternatives: input.normalizedAlternatives.map((alternative) => ({
      id: null,
      name: alternative.name,
    })),
    uniqueExpertEmails: input.uniqueExpertEmails,
    allowNoExperts: input.inputContractVersion === 2
      && collectDecisionInputLeaves(input.criteria).every((criterion) => criterion.evaluationMode === "objective"),
  });

  const alternativeEvaluationStructure = getEvaluationStructureOrThrow(
    evaluationStructureKey
  );

  if (alternativeEvaluationStructure.stage !== EVALUATION_STAGES.ALTERNATIVE_EVALUATION) {
    throw createBadRequestError(
      `Evaluation structure '${alternativeEvaluationStructure.key}' does not support stage '${EVALUATION_STAGES.ALTERNATIVE_EVALUATION}'`,
      {
        code: "EVALUATION_STRUCTURE_STAGE_MISMATCH",
        field: "evaluationStructureKey",
      }
    );
  }

  const {
    isConsensus,
    consensusThreshold,
    consensusMaxPhases,
  } = resolveIssueConsensusConfigOrThrow({
    requestedIsConsensus: input.isConsensus,
    supportsConsensus: modelSupportsConsensus,
    consensusThreshold: input.consensusThreshold,
    consensusMaxPhases: input.consensusMaxPhases,
  });
  const simulateConsensus = resolveIssueSimulationConfigOrThrow({
    simulateConsensus: input.simulateConsensus,
    isConsensus,
    supportsConsensus: modelSupportsConsensus,
    supportsConsensusSimulation: modelSupportsConsensusSimulation,
  });
  const experimentalLab = resolveExperimentalLabConfigOrThrow({ requested: input.enableExperimentalLab, model });

  const { criterionNames, isSingleLeafCriterion, orderedLeafCriteria } =
    getOrderedLeafCriterionNamesFromInputOrThrow(input.criteria);
  const weightingCriteria = input.criteriaWeightingConfig?.level === "parent"
    ? getOrderedParentCriteriaFromInputOrThrow(input.criteria)
    : orderedLeafCriteria;

  if (!isMultiCriteria && criterionNames.length > 1) {
    throw createBadRequestError(
      "Selected model does not support multiple criteria",
      {
        field: "criteria",
      }
    );
  }

  const contractLeaves = input.inputContractVersion === 2 ? collectDecisionInputLeaves(input.criteria) : null;
  const domainLeaves = contractLeaves
    ? orderedLeafCriteria.filter((leaf) => contractLeaves.find((item) => item.id === leaf.id)?.evaluationMode === "expert")
    : orderedLeafCriteria;
  const { usedDomainIds, domainIdByCriterionName } =
    domainLeaves.length === 0 && contractLeaves
      ? { usedDomainIds: [], domainIdByCriterionName: new Map() }
      : resolveExpressionDomainConfigByLeafCriteriaOrThrow({
      expressionDomainConfig: input.expressionDomainConfig,
      leafCriteria: domainLeaves,
      requiresHomogeneousExpressionDomains,
    });

  const domainDocs = usedDomainIds.length ? await loadAccessibleExpressionDomains({
    domainIdList: usedDomainIds,
    userId: ownerUserId,
    modelSupportedExpressionDomains: model.supportedExpressionDomains,
  }) : [];

  const criteriaByDraftId = new Map();
  const collectCriteriaByDraftId = (nodes) => {
    for (const criterion of nodes ?? []) {
      criteriaByDraftId.set(criterion.id, criterion);
      collectCriteriaByDraftId(criterion.children);
    }
  };
  collectCriteriaByDraftId(input.criteria);

  if (contractLeaves) {
    const mixed = contractLeaves.some((item) => item.evaluationMode === "expert")
      && contractLeaves.some((item) => item.evaluationMode === "objective");
    const reports = contractLeaves.filter((item) => item.evaluationMode === "objective").map((criterion) =>
      resolveObjectiveCriterionContract({
        criterion,
        source: verifiedGisSources?.criteria.find((item) => item.draftId === criterion.id),
        alternatives: input.normalizedAlternatives,
        model, structure: alternativeEvaluationStructure, mixed,
      })
    );
    assertObjectiveCriteriaReadyOrThrow(reports);
    if (!modelCompatibility({ model, structure: alternativeEvaluationStructure, mixed }).executionReady) {
      throw createBadRequestError("The selected model cannot execute decision contract version 2.", {
        code: "OBJECTIVE_MODEL_UNSUPPORTED", field: "selectedModelId",
      });
    }
  }

  const preparedGisIntegration = verifiedGisSources
    ? {
      ...verifiedGisSources,
      criteria: verifiedGisSources.criteria.map((source) => {
        const criterion = criteriaByDraftId.get(source.draftId);
        const domainId = criterion ? domainIdByCriterionName.get(criterion.name) : null;
        const domain = domainDocs.find((item) => String(item._id) === String(domainId));
        if (input.inputContractVersion === 2 && criterion?.evaluationMode === "objective") {
          return { ...source, evaluationMode: "objective", autoEvaluation: false };
        }
        if (input.inputContractVersion === 2 && criterion?.children?.length) {
          return {
            ...source, referenceOnly: true, autoEvaluation: false, reason: "parent_criterion",
            values: (source.values ?? []).map((cell) => ({
              ...cell, evaluationValue: null, autoEvaluation: false, reason: "parent_criterion",
            })),
          };
        }
        if (input.inputContractVersion === 2 && criterion?.evaluationMode === "expert") {
          return {
            ...source, evaluationMode: "expert", referenceOnly: false, autoEvaluation: false,
            reason: "expert_evaluation_selected",
            values: (source.values ?? []).map((cell) => ({
              ...cell, referenceValue: cell.referenceValue ?? cell.value ?? null,
              evaluationValue: null, autoEvaluation: false, reason: "expert_evaluation_selected",
            })),
          };
        }
        return resolveGisObjectiveCellCompatibility({
          source,
          domain,
          apiModelKey,
          evaluationStructureKey,
          evaluationMode: criterion?.gisEvaluationMode ?? "objective",
          referenceOnly: Boolean(criterion?.children?.length),
        });
      }),
    }
    : null;

  const fuzzyCriteriaWeightValueCount = resolveFuzzyCriteriaWeightValueCountOrThrow({
    model,
    domainDocs,
  });

  const resolvedCriteriaWeighting =
    await resolveCriteriaWeightingConfigOrThrow({
      criteriaWeightingConfig: input.criteriaWeightingConfig,
      criteriaWeightingParameters: input.criteriaWeightingParameters,
      criterionNames,
      leafCriteria: orderedLeafCriteria,
      weightingCriteria,
      isSingleLeafCriterion,
      model,
      fuzzyValueCount: fuzzyCriteriaWeightValueCount,
      decisionModelsServiceBaseUrl,
      httpClient,
    });
  if (input.inputContractVersion === 2 && !input.uniqueExpertEmails.length
    && (resolvedCriteriaWeighting.isCriteriaWeightingRequired || usesExpertWeights)) {
    throw createBadRequestError("Expert weighting requires at least one expert.", { field: "addedExperts" });
  }
  const normalizedExpertWeightsByEmail =
    validateAndNormalizeExpertWeightsOrThrow({
      model,
      expertEmails: input.uniqueExpertEmails,
      expertWeightsByEmail: input.expertWeightsByEmail,
    });

  return {
    input,
    ownerUserId,
    model,
    owner,
    expertByEmail,
    apiModelKey,
    apiEndpoint,
    evaluationStructureKey,
    modelSupportsConsensus,
    simulateConsensus,
    experimentalLab,
    isConsensus,
    consensusThreshold,
    consensusMaxPhases,
    usesCriteriaWeights,
    usesExpertWeights,
    requiresHomogeneousExpressionDomains,
    normalizedModelParameters,
    domainDocs,
    domainIdByCriterionName,
    orderedLeafCriteria,
    resolvedCriteriaWeighting,
    normalizedExpertWeightsByEmail,
    decisionModelsServiceBaseUrl,
    httpClient,
    preparedGisIntegration,
  };
};

export const persistPreparedIssueCreation = async ({
  preparedIssueCreation,
  correlationId = null,
  occurredAt = null,
  session,
  includeIssueId = false,
}) => {
  const {
    input,
    ownerUserId,
    model,
    owner,
    expertByEmail,
    apiModelKey,
    apiEndpoint,
    evaluationStructureKey,
    modelSupportsConsensus,
    simulateConsensus,
    experimentalLab,
    isConsensus,
    consensusThreshold,
    consensusMaxPhases,
    usesCriteriaWeights,
    usesExpertWeights,
    normalizedModelParameters,
    domainDocs,
    domainIdByCriterionName,
    orderedLeafCriteria,
    resolvedCriteriaWeighting,
    normalizedExpertWeightsByEmail,
    decisionModelsServiceBaseUrl,
    httpClient,
    preparedGisIntegration,
  } = preparedIssueCreation;
  const eventMetadata =
    correlationId && occurredAt
      ? { correlationId, occurredAt }
      : createIssueEventOperationMetadata();

  await assertIssueNameAvailableOrThrow({
    issueName: input.issueName,
    session,
  });

  const issue = buildIssueCreationDocument({
    ...experimentalLab,
    inputContractVersion: input.inputContractVersion,
    requiresAlternativeEvaluations: input.inputContractVersion === 2
      ? collectDecisionInputLeaves(input.criteria).some((criterion) => criterion.evaluationMode === "expert")
      : undefined,
    ownerUserId,
    model,
    apiModelKey,
    apiEndpoint,
    evaluationStructureKey,
    supportsConsensus: modelSupportsConsensus,
    simulateConsensus,
    isConsensus,
    issueName: input.issueName,
    issueDescription: input.issueDescription,
    closureDate: input.closureDate,
    usesCriteriaWeights,
    consensusMaxPhases,
    consensusThreshold,
    normalizedModelParameters,
    criteriaWeightingLevel: resolvedCriteriaWeighting.level ?? "leaf",
  });

  await issue.save({ session });

  const alternativeDocs = await createIssueAlternatives({
    issueId: issue._id,
    normalizedAlternatives: input.normalizedAlternatives,
    session,
  });

  const leafCriteria = [];
  const criterionIdByDraftId = new Map();
  await createCriteriaRecursively({
    issueId: issue._id,
    nodes: input.criteria,
    leafCriteria,
    criterionByDraftId: criterionIdByDraftId,
    session,
  });

  if (apiModelKey === "promethee_vi") {
    issue.modelParameters = remapPrometheeViParameters(issue.modelParameters, orderedLeafCriteria, criterionIdByDraftId);
    issue.markModified("modelParameters");
  }

  if (preparedGisIntegration) {
    const alternativeIdByDraftId = new Map(input.normalizedAlternatives.map((item, index) => [item.draftId, alternativeDocs[index]?._id]));
    const mappedAlternatives = preparedGisIntegration.alternatives.map((source) => ({
      alternative: alternativeIdByDraftId.get(source.draftId),
      publicationId: source.publicationId,
      geometryId: source.geometryId,
      sourceName: source.sourceName,
      projectId: source.projectId,
      geometryType: source.geometryType,
      geometryRevision: source.geometryRevision,
      geometryFingerprint: source.geometryFingerprint,
    }));
    const mappedCriteria = preparedGisIntegration.criteria.map((source) => ({
      criterion: criterionIdByDraftId.get(source.draftId),
      publicationId: source.publicationId,
      gisCriterionId: source.criterionId,
      publicationIds: source.publicationIds,
      cellSources: source.cellSources,
      sourceName: source.sourceName,
      sourceDescription: source.sourceDescription,
      unit: source.unit,
      ...(input.inputContractVersion === 2 ? {
        definitionVersion: source.definitionVersion ?? undefined,
        catalogVersion: source.catalogVersion ?? undefined,
        method: source.method ?? undefined,
      } : {}),
      ...(input.inputContractVersion === 2
        ? (source.evaluationMode ? { evaluationMode: source.evaluationMode } : {})
        : { evaluationMode: source.evaluationMode ?? "objective" }),
      referenceOnly: source.referenceOnly === true,
      autoEvaluation: source.autoEvaluation,
      reason: source.reason,
      eligibilityPolicyVersion: source.values.find((value) => value.eligibilityPolicyVersion)?.eligibilityPolicyVersion ?? null,
      values: source.values.map((value, index) => ({
        alternative: alternativeDocs[index]?._id,
        value: value.value,
        referenceValue: value.referenceValue,
        evaluationValue: value.evaluationValue,
        evaluationEligible: value.evaluationEligible,
        evaluationReason: value.evaluationReason,
        eligibilityPolicyId: value.eligibilityPolicyId,
        eligibilityPolicyVersion: value.eligibilityPolicyVersion,
        dataStatus: value.dataStatus,
        representativeness: value.representativeness,
        comparability: value.comparability,
        status: value.status,
        unit: value.unit,
        geometryId: value.geometryId,
        publicationId: value.publicationId ?? undefined,
        ...(input.inputContractVersion === 2 ? {
          publicationSchemaVersion: value.publicationSchemaVersion ?? undefined,
          preparationFingerprint: value.preparationFingerprint ?? undefined,
          geometryRevision: value.geometryRevision ?? undefined,
          geometryFingerprint: value.geometryFingerprint ?? undefined,
        } : {}),
        provenance: value.provenance,
        autoEvaluation: value.autoEvaluation,
        reason: value.reason,
      })),
    }));
    if (mappedAlternatives.some((item) => !item.alternative) || mappedCriteria.some((item) => !item.criterion || item.values.some((value) => !value.alternative))) {
      throw new AppError("GIS source references could not be linked to the created Issue documents.", { statusCode: 500, code: "GIS_REFERENCE_MAPPING_FAILED" });
    }
    const snapshot = {
      provider: "cretevalley-gis",
      publicationIds: preparedGisIntegration.publicationIds,
      alternatives: mappedAlternatives,
      criteria: mappedCriteria,
    };
    if (Buffer.byteLength(JSON.stringify(snapshot), "utf8") > 8 * 1024 * 1024) {
      throw new AppError("The verified GIS snapshot exceeds MongoDB's safe embedded document size.", { statusCode: 413, code: "GIS_SNAPSHOT_TOO_LARGE" });
    }
    issue.gisIntegration = snapshot;
  }

  await assignIssueExpressionDomainSnapshotsOrThrow({
    issueId: issue._id,
    domainDocs,
    leafCriteria: input.inputContractVersion === 2
      ? leafCriteria.filter((criterion) => criterion.evaluationMode === "expert")
      : leafCriteria,
    domainIdByCriterionName,
    session,
    allowEmpty: input.inputContractVersion === 2,
  });

  const remappedCriteriaWeighting = remapCriteriaWeightIdsToMongoCriteriaOrThrow({
    resolvedCriteriaWeighting,
    sourceLeafCriteria: orderedLeafCriteria,
    persistedLeafCriteria: leafCriteria,
  });
  const persistedCriteriaWeighting =
    await resolveDeferredCriteriaWeightingAfterPersistenceOrThrow({
      resolvedCriteriaWeighting: remappedCriteriaWeighting,
      persistedLeafCriteria: leafCriteria,
      decisionModelsServiceBaseUrl,
      httpClient,
      executionAttemptInput: { issue: null, scope: "issueCreation", actorType: "user", actorUser: ownerUserId, correlationId: eventMetadata.correlationId, evaluationStage: "criteriaWeighting", issueStage: issue.currentStage, consensusPhase: issue.consensusPhase, modelContext: { proposedIssueId: String(issue._id), issueName: input.issueName, modelId: remappedCriteriaWeighting.criteriaWeightingModel?._id ?? null, modelName: remappedCriteriaWeighting.criteriaWeightingModel?.name ?? null, apiModelKey: remappedCriteriaWeighting.criteriaWeightingApiModelKey ?? null, apiEndpointPath: remappedCriteriaWeighting.criteriaWeightingApiEndpoint?.path ?? null, evaluationStructureKey: remappedCriteriaWeighting.criteriaWeightsStructureKey ?? null, serviceBaseUrl: decisionModelsServiceBaseUrl ?? null, modelKind: "criteriaWeighting" } },
    });

  applyInitialCriteriaWeightsToIssue({
    issue,
    resolvedCriteriaWeighting: persistedCriteriaWeighting,
  });

  const initialLifecycleState = snapshotIssueLifecycle(issue);
  await writeIssueEvent({
    issueId: issue._id,
    eventType: ISSUE_EVENT_TYPES.ISSUE_STAGE_CHANGED,
    actorType: "user",
    actorUser: ownerUserId,
    stage: issue.currentStage,
    phase: issue.consensusPhase,
    occurredAt: eventMetadata.occurredAt,
    correlationId: eventMetadata.correlationId,
    previousState: { ...initialLifecycleState, currentStage: null },
    nextState: initialLifecycleState,
    details: {
      previousStage: null,
      nextStage: issue.currentStage,
      cause: "issueCreated",
    },
    session,
  });

  const initialWeights = issue?.modelParameters?.weights;
  if (initialWeights && typeof initialWeights === "object" && !Array.isArray(initialWeights)) {
    await writeCriteriaWeightsChanged({
      issue,
      previousWeightsByCriterionId: {},
      nextWeightsByCriterionId: initialWeights,
      actorType: "user",
      actorUser: ownerUserId,
      occurredAt: eventMetadata.occurredAt,
      correlationId: eventMetadata.correlationId,
      cause: "initialCriteriaWeights",
      structureKey: issue.criteriaWeightsStructureKey,
      session,
    });
  }

  let phaseStartEvent = null;
  if (issue.isConsensus === true && issue.currentStage === "alternativeEvaluation") {
    phaseStartEvent = await writeConsensusEvent({
      issue,
      eventType: ISSUE_EVENT_TYPES.CONSENSUS_PHASE_STARTED,
      phase: issue.consensusPhase,
      actorUser: ownerUserId,
      occurredAt: eventMetadata.occurredAt,
      correlationId: eventMetadata.correlationId,
      details: {
        threshold: issue.consensusThreshold,
        maxPhases: issue.consensusMaxPhases,
        simulated: issue.simulateConsensus === true,
      },
      session,
    });
  }

  const isCriteriaWeightingRequired =
    persistedCriteriaWeighting.isCriteriaWeightingRequired;

  await createIssueParticipationsAndNotifications({
    issue,
    input,
    expertByEmail,
    owner,
    isCriteriaWeightingRequired,
    normalizedExpertWeightsByEmail:
      usesExpertWeights ? normalizedExpertWeightsByEmail : null,
    correlationId: eventMetadata.correlationId,
    occurredAt: eventMetadata.occurredAt,
    session,
  });

  await issue.save({ session });
  await writeIssueStateSnapshot({ issue, snapshotType: "creation", occurredAt: eventMetadata.occurredAt, correlationId: eventMetadata.correlationId, criteriaWeightingConfiguration: resolvedCriteriaWeighting, session });
  if (phaseStartEvent) await writeIssueStateSnapshot({ issue, snapshotType: "consensusPhaseStart", occurredAt: eventMetadata.occurredAt, correlationId: eventMetadata.correlationId, sourceEvent: phaseStartEvent._id, session });
  return {
    issueName: input.issueName,
    ...(includeIssueId || persistedCriteriaWeighting.executionAttempt ? { issueId: issue._id } : {}),
    ...(persistedCriteriaWeighting.executionAttempt ? { executionAttemptId: persistedCriteriaWeighting.executionAttempt._id, initialWeights: issue.modelParameters.weights } : {}),
  };
};
