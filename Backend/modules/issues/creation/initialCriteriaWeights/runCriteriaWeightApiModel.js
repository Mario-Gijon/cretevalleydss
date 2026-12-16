import axios from "axios";
import { IssueModel } from "../../../../models/IssueModels.js";
import {
  getEvaluationStructureOrThrow,
} from "../../../decisionPlugins/evaluations/index.js";
import { validateAndNormalizeModelParametersOrThrow } from "../../../modelParameters/validateAndNormalizeModelParameters.js";
import {
  createBadRequestError,
  createInternalError,
} from "../../../../utils/common/errors.js";
import { isPlainObject } from "../../../../utils/common/objects.js";
import {
  validateCriteriaWeightingModelRuntimeConfigOrThrow,
} from "./validateCriteriaWeightModelRuntime.js";
import { executeDecisionModelRequest, executeTrackedDecisionModelRequest } from "../../modelExecution/index.js";
import { buildCriteriaWeightingExecutionResult } from "../../modelExecution/buildCriteriaWeightingExecutionResult.js";
import { buildCreatorDecisionContext } from "./buildCreatorDecisionContext.js";

const loadCriteriaWeightingModelOrThrow = async ({
  resolvedConfig,
  session = null,
}) => {
  const selectedModelId = resolvedConfig.criteriaWeightingModelId;
  const selectedModelKey = resolvedConfig.criteriaWeightingModelKey;

  if (!selectedModelId && !selectedModelKey) {
    throw createBadRequestError(
      "criteriaWeightingConfig.criteriaWeightingModelId or criteriaWeightingConfig.criteriaWeightingModelKey is required",
      {
        field: "criteriaWeightingConfig.criteriaWeightingModelId",
      }
    );
  }

  const query = {
    modelKind: "criteriaWeighting",
    $or: [
      { visibleInCriteriaWeighting: { $exists: false } },
      { visibleInCriteriaWeighting: { $ne: false } },
    ],
    "manifestSync.isStale": false,
  };

  if (selectedModelId) {
    query._id = selectedModelId;
  } else {
    query.apiModelKey = selectedModelKey;
  }

  const criteriaWeightingModel = await IssueModel.findOne(query).session(session);
  if (!criteriaWeightingModel) {
    throw createBadRequestError("Selected criteria weighting model does not exist", {
      field: selectedModelId
        ? "criteriaWeightingConfig.criteriaWeightingModelId"
        : "criteriaWeightingConfig.criteriaWeightingModelKey",
    });
  }

  return criteriaWeightingModel;
};

const validateCriteriaWeightingParametersOrThrow = ({
  criteriaWeightingModel,
  criteriaWeightingParameters,
  leafCriteria,
}) => {
  return validateAndNormalizeModelParametersOrThrow({
    model: criteriaWeightingModel,
    paramValues: criteriaWeightingParameters,
    criteriaNodes: leafCriteria,
    alternatives: [],
  });
};

export const loadCriteriaWeightingApiModelContextOrThrow = async ({
  resolvedConfig,
  criteriaWeightingParameters,
  leafCriteria,
  session = null,
}) => {
  const criteriaWeightingModel = await loadCriteriaWeightingModelOrThrow({
    resolvedConfig,
    session,
  });
  const criteriaWeightingRuntime =
    validateCriteriaWeightingModelRuntimeConfigOrThrow(criteriaWeightingModel);
  const normalizedCriteriaWeightingParameters =
    validateCriteriaWeightingParametersOrThrow({
      criteriaWeightingModel,
      criteriaWeightingParameters,
      leafCriteria,
    });

  return {
    criteriaWeightingModel,
    criteriaWeightingRuntime,
    normalizedCriteriaWeightingParameters,
  };
};

export const normalizeCreatorApiCriteriaWeightingPayloadOrThrow = async ({
  payload,
  leafCriteria,
  criteriaWeightingModel,
  criteriaWeightingRuntime,
  criteriaWeightingParameters,
  creatorDecisionContext = null,
}) => {
  const criteriaWeightingStructure = getEvaluationStructureOrThrow(
    criteriaWeightingRuntime.criteriaWeightsStructureKey
  );
  const criteria = Array.isArray(leafCriteria) ? leafCriteria : [];
  if (criteria.length === 0) {
    throw createInternalError("leafCriteria are required for creator API model mode", {
      field: "leafCriteria",
    });
  }

  const normalizedCreatorDecisionContext =
    creatorDecisionContext ??
    buildCreatorDecisionContext({
      criteriaWeightingStructure,
      criteriaWeightingModel,
      normalizedCriteriaWeightingParameters: criteriaWeightingParameters,
      leafCriteria: criteria,
    });

  const normalizedCreatorPayload =
    await criteriaWeightingStructure.save({
      mode: "submit",
      payload,
      decisionContext: normalizedCreatorDecisionContext,
    });

  return normalizedCreatorPayload;
};

const buildCreatorCriteriaWeightingRequest = async ({
  payload,
  leafCriteria,
  criteriaWeightingModel,
  criteriaWeightingRuntime,
  criteriaWeightingParameters = {},
  decisionModelsServiceBaseUrl = process.env.DECISION_MODELS_SERVICE_BASE_URL || "http://localhost:7000",
  httpClient = axios,
}) => {
  if (!decisionModelsServiceBaseUrl || typeof decisionModelsServiceBaseUrl !== "string") {
    throw createInternalError(
      "decisionModelsServiceBaseUrl is required for creator API model mode",
      {
        field: "decisionModelsServiceBaseUrl",
      }
    );
  }

  if (!httpClient || typeof httpClient.post !== "function") {
    throw createInternalError("httpClient.post is required for creator API model mode", {
      field: "httpClient",
    });
  }

  const normalizedBaseUrl = decisionModelsServiceBaseUrl.replace(/\/+$/g, "");
  const criteriaWeightingStructure = getEvaluationStructureOrThrow(
    criteriaWeightingRuntime.criteriaWeightsStructureKey
  );
  const criteria = Array.isArray(leafCriteria) ? leafCriteria : [];
  if (criteria.length === 0) {
    throw createInternalError("leafCriteria are required for creator API model mode", {
      field: "leafCriteria",
    });
  }

  const creatorDecisionContext =
    buildCreatorDecisionContext({
      criteriaWeightingStructure,
      criteriaWeightingModel,
      normalizedCriteriaWeightingParameters: criteriaWeightingParameters,
      leafCriteria: criteria,
    });
  const normalizedCreatorPayload = await normalizeCreatorApiCriteriaWeightingPayloadOrThrow({
    payload,
    leafCriteria: criteria,
    criteriaWeightingModel,
    criteriaWeightingRuntime,
    criteriaWeightingParameters,
    creatorDecisionContext,
  });

  const requestPayload = {
    modelParameters: criteriaWeightingParameters,
    evaluations: [
      {
        expert: {
          id: "creator",
          name: "Creator",
          email: "creator@local",
        },
        payload: normalizedCreatorPayload,
      },
    ],
    context: {
      issue: {
        id: creatorDecisionContext.issue.id,
        name: creatorDecisionContext.issue.name,
        currentStage: creatorDecisionContext.issue.currentStage,
        consensusThreshold:
          creatorDecisionContext.issue.consensusThreshold,
        consensusMaxPhases:
          creatorDecisionContext.issue.consensusMaxPhases,
      },
      criteria: creatorDecisionContext.leafCriteria.map(
        (criterion) => ({
          id: criterion.id,
          name: criterion.name,
          type: criterion.type || null,
        })
      ),
      consensusPhase: creatorDecisionContext.consensus.phase,
      previousStageResult: null,
      structure: creatorDecisionContext.structure,
    },
  };

  return { requestPayload, criteria, normalizedBaseUrl };
};

const normalizeCreatorWeights = ({ result, criteria, modelName }) => {
  const weights = result?.weightsByCriterion;
  if (!isPlainObject(weights) || Object.keys(weights).length !== criteria.length) {
    throw createBadRequestError(`${modelName} returned invalid criterion weights`, {
      field: "criteriaWeightingConfig.payload",
    });
  }
  const normalized = Object.fromEntries(criteria.map(({ id, name }) => {
    const value = weights[id];
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      throw createBadRequestError(`${modelName} returned an invalid weight for '${name}'`, {
        field: "criteriaWeightingConfig.payload",
      });
    }
    return [id, value];
  }));
  const total = Object.values(normalized).reduce((sum, value) => sum + value, 0);
  if (!Number.isFinite(total) || total <= 0) {
    throw createBadRequestError(`${modelName} output weights cannot be normalized`, {
      field: "criteriaWeightingConfig.payload",
    });
  }
  return Object.fromEntries(Object.entries(normalized).map(([id, value]) => [id, value / total]));
};

export const resolveCreatorApiCriteriaWeightingModelWeightsOrThrow = async (input) => {
  const { requestPayload, criteria, normalizedBaseUrl } = await buildCreatorCriteriaWeightingRequest(input);
  const { criteriaWeightingModel, criteriaWeightingRuntime, httpClient, executionAttemptInput } = input;
  const tracked = await executeTrackedDecisionModelRequest({
    attemptInput: executionAttemptInput,
    apiEndpointPath: criteriaWeightingRuntime.apiEndpoint.path,
    requestPayload,
    errorMessage: `Failed to compute ${criteriaWeightingModel.name} weights`,
    decisionModelsServiceBaseUrl: normalizedBaseUrl,
    httpClient,
    normalize: async (result) => normalizeCreatorWeights({ result, criteria, modelName: criteriaWeightingModel.name }),
  });
  return { weights: tracked.result, executionAttempt: tracked.attempt };
};

// Preview uses the same validation, request and response contracts as creation.
// It deliberately creates no issue or execution record.
export const previewCreatorCriteriaWeighting = async (input) => {
  const { requestPayload, criteria, normalizedBaseUrl } = await buildCreatorCriteriaWeightingRequest(input);
  const { criteriaWeightingModel: model, criteriaWeightingRuntime: runtime, httpClient } = input;
  const result = await executeDecisionModelRequest({
    apiEndpointPath: runtime.apiEndpoint.path,
    requestPayload,
    errorMessage: `Failed to compute ${model.name} weights`,
    decisionModelsServiceBaseUrl: normalizedBaseUrl,
    httpClient,
  });
  const validated = buildCriteriaWeightingExecutionResult({
    result, structureKey: runtime.criteriaWeightsStructureKey,
    apiModelKey: runtime.apiModelKey, apiEndpointPath: runtime.apiEndpoint.path,
  });
  return {
    weightsByCriterion: normalizeCreatorWeights({ result, criteria, modelName: model.name }),
    collectiveEvaluations: validated.collectiveEvaluations,
    consensusMeasure: validated.consensusMeasure,
  };
};
