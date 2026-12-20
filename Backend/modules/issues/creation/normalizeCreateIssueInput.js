import { isValidObjectIdLike } from "../../../utils/common/mongoose.js";
import { createBadRequestError } from "../../../utils/common/errors.js";
import { hasOwnKey, isPlainObject } from "../../../utils/common/objects.js";
import {
  ALTERNATIVE_DESCRIPTION_MAX_LENGTH,
  ALTERNATIVE_NAME_MAX_LENGTH,
  CRITERION_DESCRIPTION_MAX_LENGTH,
  CRITERION_NAME_MAX_LENGTH,
  ISSUE_DESCRIPTION_MAX_LENGTH,
  ISSUE_NAME_MAX_LENGTH,
} from "../shared/entityLimits.js";
import { GIS_PUBLICATION_UUID_RE } from "../../gisIntegration/gisPublicationClient.js";
import { SOLAR_CRITERIA } from "../../gisIntegration/solarPublicationContract.js";
import {
  collectDecisionInputLeaves, resolveDecisionInputVersionOrThrow, validateCriterionModeOrThrow,
} from "./decisionInputContract.js";
const GIS_CRITERION_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

const normalizeWhitespace = (value) => value.trim().replace(/\s+/g, " ");

const normalizeDescriptionOrThrow = ({ value, field, maxLength }) => {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") {
    throw createBadRequestError(`${field} must be a string`, { field });
  }

  const normalizedValue = value.replace(/\r\n?/g, "\n").trim();
  if (normalizedValue === "") return null;
  if (normalizedValue.length > maxLength) {
    throw createBadRequestError(`${field} must be at most ${maxLength} characters`, {
      field,
    });
  }

  return normalizedValue;
};

const requireNonEmptyStringOrThrow = ({ value, field, message }) => {
  if (typeof value !== "string") {
    throw createBadRequestError(message, {
      field,
    });
  }

  const normalizedValue = normalizeWhitespace(value);
  if (!normalizedValue) {
    throw createBadRequestError(message, {
      field,
    });
  }

  return normalizedValue;
};

const normalizeOptionalCriterionIdOrThrow = ({ value, field }) => {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value !== "string") {
    throw createBadRequestError("Criterion id must be a string when provided", {
      field,
    });
  }

  const normalizedValue = normalizeWhitespace(value);
  return normalizedValue === "" ? null : normalizedValue;
};

const normalizeGisSourceOrThrow = ({ value, field, kind }) => {
  if (value === undefined || value === null) return null;
  if (!isPlainObject(value) || value.provider !== "cretevalley-gis"
    || !GIS_PUBLICATION_UUID_RE.test(String(value.publicationId || ""))) {
    throw createBadRequestError("GIS source reference is invalid", { field });
  }
  const referenceId = kind === "alternative" ? value.geometryId : value.criterionId;
  const validReferenceId = kind === "alternative"
    ? GIS_PUBLICATION_UUID_RE.test(String(referenceId || ""))
    : GIS_CRITERION_ID_RE.test(String(referenceId || ""));
  if (!validReferenceId) {
    throw createBadRequestError("GIS source reference is invalid", { field });
  }
  const publicationIds = value.publicationIds;
  if (publicationIds !== undefined && (!Array.isArray(publicationIds) || publicationIds.length > 200
    || !publicationIds.includes(value.publicationId)
    || publicationIds.some((id) => typeof id !== "string" || !GIS_PUBLICATION_UUID_RE.test(id))
    || new Set(publicationIds).size !== publicationIds.length)) {
    throw createBadRequestError("GIS publication reference list is invalid", { field });
  }
  let cellSources;
  if (value.cellSources !== undefined) {
    if (kind !== "criterion" || !SOLAR_CRITERIA[referenceId] || !Array.isArray(value.cellSources)
      || value.cellSources.length > 200) {
      throw createBadRequestError("Solar cell source references are invalid", { field });
    }
    const seenGeometryIds = new Set();
    cellSources = value.cellSources.map((source) => {
      if (!isPlainObject(source) || source.criterionId !== referenceId
        || !GIS_PUBLICATION_UUID_RE.test(String(source.geometryId || ""))
        || !GIS_PUBLICATION_UUID_RE.test(String(source.publicationId || ""))
        || !GIS_PUBLICATION_UUID_RE.test(String(source.snapshotId || ""))
        || !GIS_PUBLICATION_UUID_RE.test(String(source.projectId || ""))
        || !Number.isSafeInteger(source.geometryRevision) || source.geometryRevision < 1
        || source.productId !== SOLAR_CRITERIA[referenceId].productId
        || source.geometryFingerprintFormat !== "sha256-postgis-ewkb-v1"
        || source.solarGeometryFingerprintFormat !== "sha256-solar-canonical-geojson-binary64-v1"
        || !/^[a-f0-9]{64}$/.test(String(source.preparationFingerprint || ""))
        || !/^[a-f0-9]{64}$/.test(String(source.geometryFingerprint || ""))
        || !/^[a-f0-9]{64}$/.test(String(source.solarGeometryFingerprint || ""))
        || !/^[a-f0-9]{64}$/.test(String(source.executionFingerprint || ""))
        || !/^[a-f0-9]{64}$/.test(String(source.contentFingerprint || ""))
        || !/^[a-f0-9]{64}$/.test(String(source.compatibilitySha256 || ""))
        || seenGeometryIds.has(source.geometryId)) {
        throw createBadRequestError("Solar cell source references are invalid", { field });
      }
      seenGeometryIds.add(source.geometryId);
      if (publicationIds && !publicationIds.includes(source.publicationId)) {
        throw createBadRequestError("Solar cell source publication is outside the criterion scope", { field });
      }
      return {
        criterionId: source.criterionId,
        geometryId: source.geometryId,
        publicationId: source.publicationId,
        preparationFingerprint: source.preparationFingerprint,
        snapshotId: source.snapshotId,
        projectId: source.projectId,
        geometryRevision: source.geometryRevision,
        geometryFingerprintFormat: source.geometryFingerprintFormat,
        geometryFingerprint: source.geometryFingerprint,
        solarGeometryFingerprintFormat: source.solarGeometryFingerprintFormat,
        solarGeometryFingerprint: source.solarGeometryFingerprint,
        executionFingerprint: source.executionFingerprint,
        contentFingerprint: source.contentFingerprint,
        compatibilitySha256: source.compatibilitySha256,
        productId: source.productId,
      };
    });
  }
  return {
    provider: "cretevalley-gis",
    publicationId: value.publicationId,
    ...(kind === "alternative" ? { geometryId: value.geometryId } : { criterionId: value.criterionId }),
    ...(publicationIds ? { publicationIds } : {}),
    ...(cellSources ? { cellSources } : {}),
  };
};

const normalizeExpertSelectionsOrThrow = (values) => {
  const uniqueExpertEmails = [];
  const seenEmails = new Set();
  let expertWeightsByEmail = null;

  for (const value of values) {
    if (typeof value === "string") {
      const normalizedEmail = normalizeWhitespace(value).toLowerCase();

      if (!normalizedEmail || seenEmails.has(normalizedEmail)) {
        continue;
      }

      seenEmails.add(normalizedEmail);
      uniqueExpertEmails.push(normalizedEmail);
      continue;
    }

    if (!isPlainObject(value)) {
      throw createBadRequestError("Each expert must be a string or an object", {
        field: "addedExperts",
      });
    }

    const normalizedEmail = requireNonEmptyStringOrThrow({
      value: value.email,
      field: "addedExperts",
      message: "Each expert email is required",
    }).toLowerCase();
    const weight = Number(value.weight);

    if (!Number.isFinite(weight)) {
      throw createBadRequestError("Expert weights are required for this model.", {
        field: "addedExperts",
      });
    }

    if (expertWeightsByEmail === null) {
      expertWeightsByEmail = {};
    }

    expertWeightsByEmail[normalizedEmail] = weight;

    if (seenEmails.has(normalizedEmail)) {
      continue;
    }

    seenEmails.add(normalizedEmail);
    uniqueExpertEmails.push(normalizedEmail);
  }

  return {
    uniqueExpertEmails,
    expertWeightsByEmail,
  };
};

const normalizeCriteriaNodesOrThrow = (criteriaNodes, field = "criteria", inputContractVersion = null) => {
  return criteriaNodes.map((node, index) => {
    const nodeField = `${field}[${index}]`;
    if (!isPlainObject(node)) {
      throw createBadRequestError("Each criterion must be an object", {
        field: nodeField,
      });
    }

    const name = requireNonEmptyStringOrThrow({
      value: node.name,
      field: `${nodeField}.name`,
      message: "Criterion name is required",
    });
    if (name.length > CRITERION_NAME_MAX_LENGTH) {
      throw createBadRequestError(
        `Criterion name must be at most ${CRITERION_NAME_MAX_LENGTH} characters`,
        { field: `${nodeField}.name` }
      );
    }
    const type = requireNonEmptyStringOrThrow({
      value: node.type,
      field: `${nodeField}.type`,
      message: "Criterion type is required",
    });
    const rawChildren = node.children;

    if (rawChildren !== undefined && !Array.isArray(rawChildren)) {
      throw createBadRequestError("Criterion children must be an array", {
        field: `${nodeField}.children`,
      });
    }

    const children = normalizeCriteriaNodesOrThrow(
      rawChildren === undefined ? [] : rawChildren,
      `${nodeField}.children`, inputContractVersion
    );
    const gisSource = normalizeGisSourceOrThrow({
      value: node.gisSource,
      field: `${nodeField}.gisSource`,
      kind: "criterion",
    });
    if (gisSource && (!node.id || String(node.id).length > 128)) {
      throw createBadRequestError("GIS criteria must have a valid draft id", {
        field: `${nodeField}.gisSource`,
      });
    }
    if (gisSource && node.gisEvaluationMode !== undefined
      && !["objective", "expert"].includes(node.gisEvaluationMode)) {
      throw createBadRequestError("GIS evaluation mode must be objective or expert", {
        field: `${nodeField}.gisEvaluationMode`,
      });
    }
    const evaluationMode = inputContractVersion === 2
      ? validateCriterionModeOrThrow({ node, children, gisSource, field: nodeField })
      : undefined;

    return {
      id: normalizeOptionalCriterionIdOrThrow({
        value: node.id,
        field: `${nodeField}.id`,
      }),
      name,
      description: normalizeDescriptionOrThrow({
        value: node.description,
        field: `${nodeField}.description`,
        maxLength: CRITERION_DESCRIPTION_MAX_LENGTH,
      }),
      type,
      gisSource,
      ...(evaluationMode ? { evaluationMode } : {}),
      ...(gisSource && inputContractVersion !== 2 ? { gisEvaluationMode: node.gisEvaluationMode ?? "objective" } : {}),
      children,
    };
  });
};

export const normalizeCreateIssueInput = (rawIssueInfo) => {
  if (rawIssueInfo === undefined || rawIssueInfo === null) {
    throw createBadRequestError("issueInfo is required", {
      field: "issueInfo",
    });
  }

  if (!isPlainObject(rawIssueInfo)) {
    throw createBadRequestError("issueInfo must be an object", {
      field: "issueInfo",
    });
  }

  const issueInfo = rawIssueInfo;
  const inputContractVersion = resolveDecisionInputVersionOrThrow(issueInfo.inputContractVersion);

  const issueName = requireNonEmptyStringOrThrow({
    value: issueInfo.issueName,
    field: "issueName",
    message: "Issue name is required",
  });
  if (issueName.length > ISSUE_NAME_MAX_LENGTH) {
    throw createBadRequestError(`Issue name must be at most ${ISSUE_NAME_MAX_LENGTH} characters`, {
      field: "issueName",
    });
  }
  const issueDescription = normalizeDescriptionOrThrow({
    value: issueInfo.issueDescription,
    field: "issueDescription",
    maxLength: ISSUE_DESCRIPTION_MAX_LENGTH,
  });
  if (!issueDescription) {
    throw createBadRequestError("issueDescription is required", {
      field: "issueDescription",
    });
  }
  const selectedModelId = requireNonEmptyStringOrThrow({
    value: issueInfo.selectedModelId,
    field: "selectedModelId",
    message: "selectedModelId is required",
  });
  const alternatives = issueInfo.alternatives;
  const hasIsConsensus = hasOwnKey(issueInfo, "isConsensus");
  const isConsensus = hasIsConsensus ? issueInfo.isConsensus : false;
  const hasSimulateConsensus = hasOwnKey(issueInfo, "simulateConsensus");
  const simulateConsensus = hasSimulateConsensus
    ? issueInfo.simulateConsensus
    : false;
  const enableExperimentalLab = hasOwnKey(issueInfo, "enableExperimentalLab")
    ? issueInfo.enableExperimentalLab : false;
  if (typeof enableExperimentalLab !== "boolean") {
    throw createBadRequestError("enableExperimentalLab must be a boolean", { field: "enableExperimentalLab" });
  }
  const criteria = issueInfo.criteria;
  const addedExperts = issueInfo.addedExperts;
  const expressionDomainConfig = issueInfo.expressionDomainConfig;
  const closureDate = issueInfo.closureDate;
  const consensusMaxPhases = issueInfo.consensusMaxPhases;
  const consensusThreshold = issueInfo.consensusThreshold;
  const paramValues = issueInfo.paramValues;
  const criteriaWeightingConfig = issueInfo.criteriaWeightingConfig;
  const criteriaWeightingParameters = issueInfo.criteriaWeightingParameters;

  if (hasIsConsensus && typeof isConsensus !== "boolean") {
    throw createBadRequestError("isConsensus must be a boolean", {
      field: "isConsensus",
    });
  }

  if (hasSimulateConsensus && typeof simulateConsensus !== "boolean") {
    throw createBadRequestError("simulateConsensus must be a boolean", {
      field: "simulateConsensus",
      code: "INVALID_SIMULATE_CONSENSUS",
    });
  }

  if (!isValidObjectIdLike(selectedModelId)) {
    throw createBadRequestError("Valid selectedModelId is required", {
      field: "selectedModelId",
    });
  }

  if (!Array.isArray(alternatives)) {
    throw createBadRequestError("alternatives must be an array", {
      field: "alternatives",
    });
  }

  if (!Array.isArray(addedExperts)) {
    throw createBadRequestError("addedExperts must be an array", {
      field: "addedExperts",
    });
  }

  if (!Array.isArray(criteria)) {
    throw createBadRequestError("criteria must be an array", {
      field: "criteria",
    });
  }

  const normalizedAlternatives = [];
  const alternativeNames = new Set();
  alternatives.forEach((alternative, index) => {
    const field = `alternatives[${index}]`;
    if (!isPlainObject(alternative)) {
      throw createBadRequestError("Each alternative must be an object", { field });
    }
    const name = requireNonEmptyStringOrThrow({
      value: alternative.name,
      field: `${field}.name`,
      message: "Alternative name is required",
    });
    if (name.length > ALTERNATIVE_NAME_MAX_LENGTH) {
      throw createBadRequestError(
        `Alternative name must be at most ${ALTERNATIVE_NAME_MAX_LENGTH} characters`,
        { field: `${field}.name` }
      );
    }
    if (alternativeNames.has(name)) {
      if (inputContractVersion === 2) throw createBadRequestError("Alternative names must be unique.", { field });
      return;
    }
    alternativeNames.add(name);
    const gisSource = normalizeGisSourceOrThrow({
      value: alternative.gisSource,
      field: `${field}.gisSource`,
      kind: "alternative",
    });
    const rawDraftId = typeof alternative.id === "string" ? alternative.id.trim() : "";
    if ((gisSource || inputContractVersion === 2) && (!rawDraftId || rawDraftId.length > 128)) {
      throw createBadRequestError("GIS alternatives require a valid draft id", {
        field: `${field}.id`,
      });
    }
    normalizedAlternatives.push({
      name,
      description: normalizeDescriptionOrThrow({
        value: alternative.description,
        field: `${field}.description`,
        maxLength: ALTERNATIVE_DESCRIPTION_MAX_LENGTH,
      }),
      ...(gisSource && { gisSource, draftId: rawDraftId }),
      ...(inputContractVersion === 2 && { draftId: rawDraftId }),
    });
  });
  if (normalizedAlternatives.length <= 1) {
    throw createBadRequestError("Must be at least two valid alternatives", {
      field: "alternatives",
    });
  }

  const { uniqueExpertEmails, expertWeightsByEmail } =
    normalizeExpertSelectionsOrThrow(addedExperts);

  if (uniqueExpertEmails.length === 0 && inputContractVersion !== 2) {
    throw createBadRequestError("Must be at least one expert", {
      field: "addedExperts",
    });
  }

  if (criteria.length === 0) {
    throw createBadRequestError("At least one criterion is required", {
      field: "criteria",
    });
  }

  const normalizedCriteria = normalizeCriteriaNodesOrThrow(criteria, "criteria", inputContractVersion);
  if (inputContractVersion === 2) {
    if (!uniqueExpertEmails.length && collectDecisionInputLeaves(normalizedCriteria)
      .some((criterion) => criterion.evaluationMode === "expert")) {
      throw createBadRequestError("Expert evaluations require at least one expert.", { field: "addedExperts" });
    }
    const ids = [];
    const collectIds = (nodes) => nodes.forEach((node) => {
      ids.push(node.id);
      collectIds(node.children);
    });
    collectIds(normalizedCriteria);
    const alternativeIds = normalizedAlternatives.map((item) => item.draftId);
    if (ids.some((id) => !id || id.length > 128) || new Set(ids).size !== ids.length
      || new Set(alternativeIds).size !== alternativeIds.length) {
      throw createBadRequestError("Decision input requires unique criterion and alternative identifiers.", {
        code: "DECISION_INPUT_IDENTITIES_INVALID", field: "criteria",
      });
    }
  }
  const gisAlternativeDraftIds = normalizedAlternatives.filter((item) => item.gisSource).map((item) => item.draftId);
  const collectGisCriterionDraftIds = (nodes) => nodes.flatMap((node) => [
    ...(node.gisSource ? [node.id] : []),
    ...collectGisCriterionDraftIds(node.children),
  ]);
  const gisCriterionDraftIds = collectGisCriterionDraftIds(normalizedCriteria);
  if (new Set(gisAlternativeDraftIds).size !== gisAlternativeDraftIds.length
    || new Set(gisCriterionDraftIds).size !== gisCriterionDraftIds.length) {
    throw createBadRequestError("GIS source draft identifiers must be unique", { field: "gisSource" });
  }

  const needsDomains = inputContractVersion !== 2
    || collectDecisionInputLeaves(normalizedCriteria).some((item) => item.evaluationMode === "expert");
  if (needsDomains && !isPlainObject(expressionDomainConfig)) {
    throw createBadRequestError("expressionDomainConfig is required", {
      field: "expressionDomainConfig",
    });
  }

  if (paramValues !== undefined && !isPlainObject(paramValues)) {
    throw createBadRequestError("paramValues must be an object", {
      field: "paramValues",
    });
  }

  if (
    criteriaWeightingParameters !== undefined &&
    !isPlainObject(criteriaWeightingParameters)
  ) {
    throw createBadRequestError("criteriaWeightingParameters must be an object", {
      field: "criteriaWeightingParameters",
    });
  }

  if (!needsDomains && expressionDomainConfig != null) {
    throw createBadRequestError("Objective-only issues must not assign preference domains.", {
      field: "expressionDomainConfig",
    });
  }
  const mode = needsDomains ? requireNonEmptyStringOrThrow({
    value: expressionDomainConfig.mode,
    field: "expressionDomainConfig.mode",
    message: "expressionDomainConfig.mode must be 'global' or 'byCriterion'",
  }) : null;
  if (needsDomains && mode !== "global" && mode !== "byCriterion") {
    throw createBadRequestError("expressionDomainConfig.mode must be 'global' or 'byCriterion'", {
      field: "expressionDomainConfig",
    });
  }

  const normalizedExpressionDomainConfig =
    !needsDomains ? null : mode === "global"
      ? {
        mode,
        globalDomainId: requireNonEmptyStringOrThrow({
          value: expressionDomainConfig.globalDomainId,
          field: "expressionDomainConfig.globalDomainId",
          message: "expressionDomainConfig.globalDomainId is required",
        }),
      }
      : {
        mode,
        domainsByCriterion: isPlainObject(expressionDomainConfig.domainsByCriterion)
          ? Object.fromEntries(
            Object.entries(expressionDomainConfig.domainsByCriterion).map(
              ([criterionName, domainId]) => [
                requireNonEmptyStringOrThrow({
                  value: criterionName,
                  field: "expressionDomainConfig.domainsByCriterion",
                  message:
                    "expressionDomainConfig.domainsByCriterion contains an invalid criterion name",
                }),
                requireNonEmptyStringOrThrow({
                  value: domainId,
                  field: "expressionDomainConfig.domainsByCriterion",
                  message:
                    "expressionDomainConfig.domainsByCriterion contains an invalid domain id",
                }),
              ]
            )
          )
          : null,
      };

  if (mode === "byCriterion" && !normalizedExpressionDomainConfig.domainsByCriterion) {
    throw createBadRequestError("expressionDomainConfig.domainsByCriterion is required", {
      field: "expressionDomainConfig",
    });
  }

  return {
    ...(inputContractVersion === 2 ? { inputContractVersion } : {}),
    issueName,
    issueDescription,
    selectedModelId,
    normalizedAlternatives,
    isConsensus,
    simulateConsensus,
    enableExperimentalLab,
    criteria: normalizedCriteria,
    uniqueExpertEmails,
    expressionDomainConfig: normalizedExpressionDomainConfig,
    closureDate,
    consensusMaxPhases,
    consensusThreshold,
    paramValues: paramValues === undefined ? {} : paramValues,
    criteriaWeightingConfig,
    criteriaWeightingParameters:
      criteriaWeightingParameters === undefined
        ? {}
        : criteriaWeightingParameters,
    expertWeightsByEmail,
  };
};
