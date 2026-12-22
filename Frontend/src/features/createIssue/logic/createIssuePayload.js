import { getLeafCriteria } from "../../../utils/criteria.utils";
import { hasDeclaredWaspasExperiments, hasDeclaredPrivateWeights } from "../../../utils/experimentalLabCapabilities.js";
import { getDecisionDomainLeaves, decisionDomainConfig, requiresIssueExperts, hasObjectiveCriteria, toExpertDecisionCriteria } from "./createIssueDecisionInput";
import { isPlainObject } from "../../../utils/common/objects";
import {
  resolveExpressionDomainOptions,
  validateExpressionDomainConfig,
} from "../../../utils/domainAssignments.utils";
import { pruneCreateIssueParameterValues } from "../../modelParameters/draft";
import {
  CREATE_ISSUE_CRITERIA_WEIGHTING_MODES,
  modelUsesCriteriaWeights,
  resolveAssignedFuzzyValueCount,
  validateCreateIssueFuzzyCriteriaWeighting,
  validateCreateIssueManualCriteriaWeighting,
} from "./createIssueCriteriaWeighting";
import {
  modelUsesExpertWeights,
  validateExpertWeights,
} from "./createIssueExpertWeights";
import { resolveCriteriaWeightingLevel } from "./createIssueCriteriaWeightingModes";
import { normalizeCreateIssueAlternatives } from "./createIssueAlternativeIds";

const CRITERIA_WEIGHTING_REQUEST_FIELDS = Object.freeze([
  "mode",
  "source",
  "method",
  "structureKey",
  "criteriaWeightingModelId",
  "criteriaWeightingModelKey",
  "criteriaWeightingParameters",
  "payload",
  "level",
]);

const normalizeConsensusMaxPhases = (value) =>
  value === null || value === undefined || value === "" ? null : Number(value);

const normalizeCriteriaWeightingParameters = (criteriaWeightingConfig) =>
  criteriaWeightingConfig?.criteriaWeightingParameters &&
  typeof criteriaWeightingConfig.criteriaWeightingParameters === "object" &&
  !Array.isArray(criteriaWeightingConfig.criteriaWeightingParameters)
    ? criteriaWeightingConfig.criteriaWeightingParameters
    : {};

const buildCriteriaWeightingRequestConfig = (criteriaWeightingConfig) => {
  if (!isPlainObject(criteriaWeightingConfig)) {
    return criteriaWeightingConfig;
  }

  const requestConfig = Object.fromEntries(
    CRITERIA_WEIGHTING_REQUEST_FIELDS
      .filter((field) => Object.hasOwn(criteriaWeightingConfig, field))
      .map((field) => [field, criteriaWeightingConfig[field]])
  );

  return {
    ...requestConfig,
    level: resolveCriteriaWeightingLevel(criteriaWeightingConfig),
  };
};

export const buildCreateIssueRequestPayload = ({
  allData,
  selectedModel,
  modelSupportsConsensusSimulation,
  simulateConsensus,
  consensusMaxPhases,
  consensusThreshold,
  criteria,
  globalDomains,
  expressionDomains,
  expressionDomainConfig,
  criteriaWeightingConfig,
  expertWeights,
  paramValues,
}) => {
  if (!selectedModel || typeof selectedModel !== "object") {
    return {
      ok: false,
      errorMessage: "You must select a model before creating the issue.",
    };
  }

  const normalizedAlternatives = normalizeCreateIssueAlternatives(
    allData?.alternatives
  );
  if (normalizedAlternatives.length === 0) {
    return {
      ok: false,
      errorMessage: "You must add at least one alternative before creating the issue.",
    };
  }

  const normalizedExperts = Array.isArray(allData?.addedExperts)
    ? allData.addedExperts
    : [];
  const needsExperts = requiresIssueExperts({ inputContractVersion: allData?.inputContractVersion,
    criteria, usesExpertWeights: modelUsesExpertWeights(selectedModel), criteriaWeightingConfig });
  if (normalizedExperts.length === 0 && needsExperts) {
    return {
      ok: false,
      errorMessage: "You must select at least one expert before creating the issue.",
    };
  }

  const modelRequiresConsensus = selectedModel?.supportsConsensus === true;

  const { validDomainIdSet } = resolveExpressionDomainOptions(
    selectedModel,
    globalDomains,
    expressionDomains
  );

  const leafCriteria = getLeafCriteria(criteria);
  if (leafCriteria.length === 0) {
    return {
      ok: false,
      errorMessage: "You must define at least one criterion before creating the issue.",
    };
  }

  const preferenceLeaves = getDecisionDomainLeaves(criteria, allData?.inputContractVersion);
  if (preferenceLeaves.length &&
    !validateExpressionDomainConfig({
      expressionDomainConfig: decisionDomainConfig(expressionDomainConfig, criteria, allData?.inputContractVersion),
    leafCriteria: preferenceLeaves,
    validDomainIdSet,
    requiresHomogeneousExpressionDomains:
      selectedModel?.requiresHomogeneousExpressionDomains === true,
  })
  ) {
    return {
      ok: false,
      errorMessage:
        "You must assign a compatible expression domain to every leaf criterion before creating the issue.",
    };
  }

  if (selectedModel?.isMultiCriteria !== true && leafCriteria.length > 1) {
    return {
      ok: false,
      errorMessage: "This model does not support multiple criteria.",
    };
  }

  const rawConsensusThreshold = consensusThreshold;
  const normalizedConsensusThreshold = Number(rawConsensusThreshold);
  if (
    modelRequiresConsensus &&
    (
      rawConsensusThreshold === "" ||
      !Number.isFinite(normalizedConsensusThreshold) ||
      normalizedConsensusThreshold < 0 ||
      normalizedConsensusThreshold > 1
    )
  ) {
    return {
      ok: false,
      errorMessage: "Consensus threshold must be a finite number between 0 and 1.",
    };
  }

  const normalizedConsensusMaxPhases = normalizeConsensusMaxPhases(
    consensusMaxPhases
  );
  if (
    modelRequiresConsensus &&
    normalizedConsensusMaxPhases !== null &&
    (
      !Number.isFinite(normalizedConsensusMaxPhases) ||
      !Number.isInteger(normalizedConsensusMaxPhases) ||
      normalizedConsensusMaxPhases <= 0
    )
  ) {
    return {
      ok: false,
      errorMessage: "Max consensus rounds must be a positive integer or unlimited.",
    };
  }

  const modelNeedsCriteriaWeights = modelUsesCriteriaWeights(selectedModel);
  const modelNeedsExpertWeights = modelUsesExpertWeights(selectedModel);
  if (modelNeedsCriteriaWeights) {
    if (!criteriaWeightingConfig || typeof criteriaWeightingConfig !== "object") {
      return {
        ok: false,
        errorMessage: "Criteria weighting configuration is required.",
      };
    }
  }

  if (
    modelNeedsCriteriaWeights &&
    criteriaWeightingConfig.mode ===
      CREATE_ISSUE_CRITERIA_WEIGHTING_MODES.CREATOR_FUZZY
  ) {
    const fuzzyValueCount = resolveAssignedFuzzyValueCount({
      expressionDomainConfig,
      leafCriteria,
      globalDomains,
      expressionDomains,
    });
    const fuzzyValidationError = validateCreateIssueFuzzyCriteriaWeighting({
      criteriaWeightingConfig,
      leafCriteria,
      fuzzyValueCount,
    });
    if (fuzzyValidationError) {
      return {
        ok: false,
        errorMessage: fuzzyValidationError,
      };
    }
  }

  if (
    modelNeedsCriteriaWeights &&
    leafCriteria.length > 1 &&
    criteriaWeightingConfig.mode ===
      CREATE_ISSUE_CRITERIA_WEIGHTING_MODES.CREATOR_MANUAL
  ) {
    const manualValidationError = validateCreateIssueManualCriteriaWeighting({
      criteriaWeightingConfig,
      leafCriteria,
    });
    if (manualValidationError) {
      return {
        ok: false,
        errorMessage: manualValidationError,
      };
    }
  }

  if (modelNeedsExpertWeights) {
    const expertWeightValidation = validateExpertWeights({
      expertEmails: allData.addedExperts,
      expertWeights,
    });

    if (!expertWeightValidation.valid) {
      return {
        ok: false,
        errorMessage: expertWeightValidation.message,
      };
    }
  }

  const issueInfoPayload = { ...allData };
  issueInfoPayload.enableExperimentalLab = allData?.enableExperimentalLab === true
    && selectedModel?.experimentalLabCapability?.version === 1
    && (selectedModel?.experimentalLabCapability?.contract === "topsisNumericWeightsV1"
      || (selectedModel?.apiModelKey === "vikor" && selectedModel.experimentalLabCapability.contract === "vikorNumericWeightsV1")
      || hasDeclaredWaspasExperiments(selectedModel?.experimentalLabCapability) || hasDeclaredPrivateWeights(selectedModel));
  if (allData?.inputContractVersion === 2) {
    issueInfoPayload.expressionDomainConfig = decisionDomainConfig(expressionDomainConfig, criteria, 2);
    if (!hasObjectiveCriteria(criteria)) {
      delete issueInfoPayload.inputContractVersion;
      issueInfoPayload.criteria = toExpertDecisionCriteria(criteria);
    }
  }
  delete issueInfoPayload.expertWeights;
  issueInfoPayload.criteriaWeightingConfig =
    buildCriteriaWeightingRequestConfig(
      issueInfoPayload.criteriaWeightingConfig
    );
  issueInfoPayload.isConsensus = modelRequiresConsensus;
  issueInfoPayload.simulateConsensus =
    modelRequiresConsensus &&
    modelSupportsConsensusSimulation &&
    simulateConsensus;
  if (modelRequiresConsensus) {
    issueInfoPayload.consensusThreshold = normalizedConsensusThreshold;
    issueInfoPayload.consensusMaxPhases = normalizedConsensusMaxPhases;
  }
  issueInfoPayload.paramValues = pruneCreateIssueParameterValues({
    selectedModel,
    values: paramValues,
  });
  issueInfoPayload.criteriaWeightingParameters = normalizeCriteriaWeightingParameters(
    criteriaWeightingConfig
  );
  issueInfoPayload.addedExperts = modelNeedsExpertWeights
    ? normalizedExperts.map((email) => ({
        email,
        weight: expertWeights[email],
      }))
    : normalizedExperts;
  issueInfoPayload.alternatives = normalizedAlternatives.map((alternative) => ({
    name: alternative?.name,
    description: alternative?.description ?? "",
    ...(issueInfoPayload.inputContractVersion === 2 ? { id: alternative.id } : {}),
    ...(alternative.gisSource ? {
      id: alternative.id,
      gisSource: {
        provider: alternative.gisSource.provider,
        publicationId: alternative.gisSource.publicationId,
        ...(alternative.gisSource.publicationIds ? { publicationIds: alternative.gisSource.publicationIds } : {}),
        geometryId: alternative.gisSource.geometryId,
      },
    } : {}),
  }));

  return {
    ok: true,
    payload: {
      ...issueInfoPayload,
      selectedModelId: selectedModel?._id || null,
    },
  };
};
