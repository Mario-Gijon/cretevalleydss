import { Criterion } from "../../../models/Criteria.js";
import { IssueExpressionDomain } from "../../../models/IssueExpressionDomains.js";
import { IssueModel } from "../../../models/IssueModels.js";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { Participation } from "../../../models/Participations.js";
import { getStageStandardResult } from "../stageResults/stageResultContract.js";
import { createBadRequestError } from "../../../utils/common/errors.js";
import { toIdString } from "../../../utils/common/ids.js";
import { isPlainObject } from "../../../utils/common/objects.js";
import {
  EVALUATION_STAGES,
} from "../../decisionPlugins/evaluations/evaluationStages.js";
import { getEvaluationStructureOrThrow } from "../../decisionPlugins/evaluations/evaluationStructureRegistry.js";
import { buildCriteriaTreeFromDocs } from "../shared/criteriaTree.js";
import {
  comparePositionId,
  getOrderedAlternativesDb,
  getOrderedLeafCriteriaDb,
  getOrderedParentCriteriaFromDocsOrThrow,
} from "../shared/ordering.js";
import { serializeIssueExpressionDomainSnapshot } from "./evaluationStructureData.js";

const hasUsableSerializedExpressionDomain = (expressionDomain) =>
  Boolean(
    expressionDomain &&
      typeof expressionDomain === "object" &&
      !Array.isArray(expressionDomain) &&
      typeof expressionDomain.typeKey === "string" &&
      expressionDomain.typeKey.trim()
  );

const isObjectCriterion = (criterion) =>
  Boolean(
    criterion &&
      typeof criterion === "object" &&
      !Array.isArray(criterion)
  );

const cloneSerializable = (value, fallback) => {
  if (value === undefined) {
    return fallback;
  }

  if (value === null) {
    return null;
  }

  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return fallback;
  }
};

const normalizePositiveIntegerOrNull = (value) =>
  Number.isInteger(value) && value > 0 ? value : null;

const normalizeNonNegativeIntegerOrNull = (value) =>
  Number.isInteger(value) && value >= 0 ? value : null;

const normalizeFiniteNumberOrNull = (value) =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

const resolveStructureForIssueStageOrNull = ({ issue, stage, structure }) => {
  if (structure && typeof structure === "object") {
    return structure;
  }

  const normalizedStage =
    stage ||
    (Object.values(EVALUATION_STAGES).includes(issue?.currentStage)
      ? issue.currentStage
      : null);

  if (!normalizedStage) {
    return null;
  }

  const structureKeyByStage = {
    [EVALUATION_STAGES.CRITERIA_WEIGHTING]:
      issue?.criteriaWeightsStructureKey,
    [EVALUATION_STAGES.ALTERNATIVE_EVALUATION]:
      issue?.evaluationStructureKey,
  };
  const structureKey = structureKeyByStage[normalizedStage];

  if (!structureKey) {
    return null;
  }

  return getEvaluationStructureOrThrow(structureKey);
};

const normalizeProvidedLeafCriteriaOrThrow = async ({ leafCriteria, issue }) => {
  if (!Array.isArray(leafCriteria)) {
    return leafCriteria;
  }

  const objectCriteria = leafCriteria.filter(isObjectCriterion);

  if (objectCriteria.length === 0) {
    return leafCriteria;
  }

  const criteriaNeedingCriterionLookup = objectCriteria.filter(
    (criterion) =>
      !(issue?.inputContractVersion === 2 && criterion.evaluationMode === "objective") &&
      !hasUsableSerializedExpressionDomain(criterion.expressionDomain) &&
      !toIdString(criterion.expressionDomain)
  );

  const criteriaMissingResolutionSource = criteriaNeedingCriterionLookup.filter(
    (criterion) => !toIdString(criterion?._id)
  );

  if (criteriaMissingResolutionSource.length > 0) {
    throw createBadRequestError(
      "Each leaf criterion must have an expression domain snapshot",
      {
        field: "expressionDomain",
        details: {
          missingCriteria: criteriaMissingResolutionSource.map((criterion) =>
            String(criterion?.name || "")
          ),
        },
      }
    );
  }

  const criterionIds = Array.from(
    new Set(
      criteriaNeedingCriterionLookup
        .map((criterion) => toIdString(criterion?._id))
        .filter(Boolean)
    )
  );

  const criteriaFromDb =
    criterionIds.length > 0
      ? await Criterion.find({
          _id: { $in: criterionIds },
        })
          .select("_id expressionDomain")
          .lean()
      : [];

  const criterionById = new Map(
    criteriaFromDb
      .map((criterion) => [toIdString(criterion?._id), criterion])
      .filter(([criterionId]) => Boolean(criterionId))
  );

  const missingCriterionIds = criterionIds.filter(
    (criterionId) => !criterionById.has(criterionId)
  );

  if (missingCriterionIds.length > 0) {
    throw createBadRequestError(
      "Leaf criteria are missing required criterion records to resolve expression domains",
      {
        field: "leafCriteria",
        details: {
          missingCriterionIds,
        },
      }
    );
  }

  const snapshotIds = Array.from(
    new Set(
      objectCriteria
        .map((criterion) => {
          if (issue?.inputContractVersion === 2 && criterion.evaluationMode === "objective") return null;
          if (hasUsableSerializedExpressionDomain(criterion.expressionDomain)) {
            return null;
          }

          const directSnapshotId = toIdString(criterion?.expressionDomain);
          if (directSnapshotId) {
            return directSnapshotId;
          }

          const criterionId = toIdString(criterion?._id);
          const dbCriterion = criterionById.get(criterionId);

          if (hasUsableSerializedExpressionDomain(dbCriterion?.expressionDomain)) {
            return null;
          }

          return toIdString(dbCriterion?.expressionDomain);
        })
        .filter(Boolean)
    )
  );

  const snapshots =
    snapshotIds.length > 0
      ? await IssueExpressionDomain.find({
          _id: { $in: snapshotIds },
        })
          .select(
            "_id name typeKey definition"
          )
          .lean()
      : [];

  const snapshotById = new Map(
    snapshots
      .map((snapshot) => [toIdString(snapshot?._id), snapshot])
      .filter(([snapshotId]) => Boolean(snapshotId))
  );

  return leafCriteria.map((criterion) => {
    if (!isObjectCriterion(criterion)) {
      return criterion;
    }
    if (issue?.inputContractVersion === 2 && criterion.evaluationMode === "objective") {
      return { ...criterion, expressionDomain: null };
    }

    if (hasUsableSerializedExpressionDomain(criterion.expressionDomain)) {
      return criterion;
    }

    const criterionId = toIdString(criterion?._id);
    const dbCriterion = criterionById.get(criterionId);
    const fallbackExpressionDomain = dbCriterion?.expressionDomain;

    if (hasUsableSerializedExpressionDomain(fallbackExpressionDomain)) {
      return {
        ...criterion,
        expressionDomain: fallbackExpressionDomain,
      };
    }

    const snapshotId =
      toIdString(criterion.expressionDomain) ||
      toIdString(fallbackExpressionDomain);
    const snapshot = snapshotById.get(snapshotId);
    const serialized = serializeIssueExpressionDomainSnapshot(snapshot);

    if (!serialized || !serialized.typeKey) {
      throw createBadRequestError(
        `Expression domain snapshot is missing or invalid for criterion '${String(criterion?.name || "")}'`,
        {
          field: "expressionDomain",
          details: {
            criterionId: criterionId || null,
            expressionDomainId: snapshotId || null,
          },
        }
      );
    }

    return {
      ...criterion,
      expressionDomain: serialized,
    };
  });
};

const serializeAlternativeItemsOrThrow = async ({ issue, alternatives }) => {
  const sourceAlternatives = Array.isArray(alternatives)
    ? alternatives
    : await getOrderedAlternativesDb({
        issueId: issue?._id || issue?.id,
        issueDoc: issue?._id ? issue : null,
        select: "_id name",
        lean: true,
      });

  if (!Array.isArray(sourceAlternatives) || sourceAlternatives.length === 0) {
    throw createBadRequestError("Issue has no alternatives", {
      field: "alternatives",
    });
  }

  return sourceAlternatives.map((alternative) => ({
    id: toIdString(alternative?._id || alternative?.id) || null,
    name: typeof alternative?.name === "string" ? alternative.name.trim() : "",
  }));
};

const serializeLeafCriterionItemsOrThrow = async ({ issue, leafCriteria }) => {
  const sourceLeafCriteria = Array.isArray(leafCriteria)
    ? leafCriteria
    : await getOrderedLeafCriteriaDb({
        issueId: issue?._id || issue?.id,
        issueDoc: issue?._id ? issue : null,
        select: "_id name type isLeaf parentCriterion expressionDomain evaluationMode",
        lean: true,
      });

  const resolvedLeafCriteria = await normalizeProvidedLeafCriteriaOrThrow({
    leafCriteria: sourceLeafCriteria,
    issue,
  });

  if (!Array.isArray(resolvedLeafCriteria) || resolvedLeafCriteria.length === 0) {
    throw createBadRequestError("Issue has no leaf criteria", {
      field: "criteria",
    });
  }

  const gisCriterionById = new Map((issue?.gisIntegration?.criteria || []).map((item) => [
    toIdString(item?.criterion) || null,
    item,
  ]));
  return resolvedLeafCriteria.map((criterion) => {
    const id = toIdString(criterion?._id || criterion?.id) || null;
    const gis = gisCriterionById.get(id);
    return {
      id,
      name:
        typeof criterion === "string"
          ? criterion.trim()
          : typeof criterion?.name === "string"
            ? criterion.name.trim()
            : "",
      type:
        typeof criterion === "string"
          ? null
          : typeof criterion?.type === "string"
            ? criterion.type
            : null,
      ...(issue?.inputContractVersion === 2 ? { evaluationMode: criterion.evaluationMode } : {}),
      expressionDomain:
        typeof criterion === "string"
          ? null
          : hasUsableSerializedExpressionDomain(criterion?.expressionDomain)
            ? cloneSerializable(criterion.expressionDomain, null)
            : null,
      ...(gis ? {
        gisObjective: {
          provider: "cretevalley-gis",
          publicationId: gis.publicationId,
          criterionId: gis.gisCriterionId,
          sourceName: gis.sourceName,
          sourceDescription: gis.sourceDescription,
          unit: gis.unit,
          ...(gis.evaluationMode ? { evaluationMode: gis.evaluationMode } : {}),
          ...(gis.referenceOnly === true ? { referenceOnly: true } : {}),
          autoEvaluation: gis.autoEvaluation === true,
          reason: gis.reason || null,
          values: (gis.values || []).map((item) => ({
            alternativeId: toIdString(item.alternative) || null,
            value: Number.isFinite(item.value) ? item.value : null,
            referenceValue: Number.isFinite(item.referenceValue) ? item.referenceValue : null,
            evaluationValue: Number.isFinite(item.evaluationValue) ? item.evaluationValue : null,
            ...(typeof item.evaluationEligible === "boolean" ? { evaluationEligible: item.evaluationEligible } : {}),
            ...(item.evaluationReason ? { evaluationReason: item.evaluationReason } : {}),
            ...(item.eligibilityPolicyId ? { eligibilityPolicyId: item.eligibilityPolicyId } : {}),
            ...(item.eligibilityPolicyVersion ? { eligibilityPolicyVersion: item.eligibilityPolicyVersion } : {}),
            ...(item.dataStatus ? { dataStatus: item.dataStatus } : {}),
            ...(item.representativeness ? { representativeness: item.representativeness } : {}),
            ...(item.comparability ? { comparability: item.comparability } : {}),
            ...(issue?.inputContractVersion === 2 ? {
              publicationId: item.publicationId ?? null,
              preparationFingerprint: item.preparationFingerprint ?? null,
              geometryId: item.geometryId ?? null,
              provenance: cloneSerializable(item.provenance, null),
            } : {}),
            status: item.status,
            unit: item.unit,
            ...(typeof item.autoEvaluation === "boolean" ? { autoEvaluation: item.autoEvaluation } : {}),
            ...(item.reason ? { reason: item.reason } : {}),
          })),
        },
      } : {}),
    };
  });
};

const serializeCriteriaTree = ({ criteriaDocs, leafItems }) => {
  if (!Array.isArray(criteriaDocs) || criteriaDocs.length === 0) {
    return [];
  }

  const positionById = new Map(
    criteriaDocs.map((criterion) => [
      toIdString(criterion?._id || criterion?.id) || null,
      criterion?.position,
    ])
  );
  const getPositionOrThrow = (criterionId) => {
    const position = positionById.get(criterionId);

    if (Number.isInteger(position) && position >= 0) {
      return position;
    }

    throw createBadRequestError("Criterion is missing a valid position", {
      field: "criteria.position",
      details: {
        criterionId,
      },
    });
  };
  const leafItemById = new Map(
    leafItems
      .filter((criterion) => Boolean(criterion?.id))
      .map((criterion) => [criterion.id, criterion])
  );

  return buildCriteriaTreeFromDocs({
    criteriaDocs,
    mapNode: (criterion) => {
      const criterionId = toIdString(criterion?._id || criterion?.id) || null;
      const leafItem = criterionId ? leafItemById.get(criterionId) : null;

      return {
        id: criterionId,
        name: typeof criterion?.name === "string" ? criterion.name.trim() : "",
        type: typeof criterion?.type === "string" ? criterion.type : null,
        expressionDomain: leafItem
          ? cloneSerializable(leafItem.expressionDomain, null)
          : null,
        children: [],
      };
    },
    sortChildren: (left, right) =>
      comparePositionId(
        getPositionOrThrow(left.id || null),
        left.id || "",
        getPositionOrThrow(right.id || null),
        right.id || ""
      ),
  });
};

const loadCriteriaTreeDocs = async ({ issue, criteria }) => {
  if (Array.isArray(criteria) && criteria.length > 0) {
    return criteria;
  }

  return Criterion.find({
    issue: issue?._id || issue?.id,
  })
    .select("_id name type isLeaf parentCriterion expressionDomain position")
    .lean();
};

const loadModelSummary = async ({ issue, stage }) => {
  const usesCriteriaWeightingModel =
    stage === EVALUATION_STAGES.CRITERIA_WEIGHTING &&
    issue?.criteriaWeightingModel;
  const issueModel = usesCriteriaWeightingModel
    ? issue.criteriaWeightingModel
    : issue?.model;
  const issueModelId =
    issueModel && typeof issueModel === "object"
      ? toIdString(issueModel?._id || issueModel?.id) || null
      : toIdString(issueModel) || null;

  const loadedModel =
    issueModel &&
    typeof issueModel === "object" &&
    typeof issueModel?.name === "string"
      ? issueModel
      : issueModelId
        ? await IssueModel.findById(issueModelId)
            .select("_id name apiModelKey")
            .lean()
        : null;

  return {
    id: issueModelId,
    name:
      typeof loadedModel?.name === "string"
        ? loadedModel.name
        : null,
    apiModelKey:
      typeof (
        usesCriteriaWeightingModel
          ? issue?.criteriaWeightingApiModelKey
          : issue?.apiModelKey
      ) === "string"
        ? usesCriteriaWeightingModel
          ? issue.criteriaWeightingApiModelKey
          : issue.apiModelKey
        : typeof loadedModel?.apiModelKey === "string"
          ? loadedModel.apiModelKey
          : null,
  };
};

const loadPreviousCollectiveEvaluations = async ({
  issue,
  stage,
  consensusPhase,
}) => {
  if (stage !== EVALUATION_STAGES.ALTERNATIVE_EVALUATION) {
    return {};
  }

  if (!Number.isInteger(consensusPhase) || consensusPhase <= 0) {
    return {};
  }

  const previousStageResult = await IssueStageResult.findOne({
    issue: issue?._id || issue?.id,
    stage: EVALUATION_STAGES.ALTERNATIVE_EVALUATION,
    consensusPhase: consensusPhase - 1,
  }).lean();

  const standardResult = getStageStandardResult(previousStageResult);
  return isPlainObject(standardResult.collectiveEvaluations)
    ? cloneSerializable(standardResult.collectiveEvaluations, {})
    : {};
};

const loadExpertsAndWeights = async ({ issue }) => {
  const issueId = issue?._id || issue?.id;

  if (!issueId || issueId === "creation") {
    return {
      experts: [],
      expertWeights: {},
    };
  }

  const participations = await Participation.find({
    issue: issueId,
    invitationStatus: "accepted",
  })
    .select("expert weight joinedAt")
    .sort({ joinedAt: 1, _id: 1 })
    .populate("expert", "_id name")
    .lean();
  const experts = [];
  const expertWeights = {};

  for (const participation of participations) {
    const expert = participation?.expert;
    const id = toIdString(expert?._id || expert);

    if (!id) {
      continue;
    }

    experts.push({
      id,
      name:
        expert && typeof expert === "object" && typeof expert.name === "string"
          ? expert.name
          : null,
    });

    if (participation.weight !== null && participation.weight !== undefined) {
      expertWeights[id] = cloneSerializable(participation.weight, null);
    }
  }

  return {
    experts,
    expertWeights,
  };
};

const resolveCriteriaWeights = (issue) =>
  isPlainObject(issue?.modelParameters?.weights)
    ? cloneSerializable(issue.modelParameters.weights, {})
    : {};

export const buildDecisionContext = async ({
  issue,
  structure = null,
  stage = null,
  consensusPhase = null,
  alternatives = null,
  leafCriteria = null,
  criteria = null,
  collectiveEvaluations = null,
}) => {
  const resolvedStructure = resolveStructureForIssueStageOrNull({
    issue,
    stage,
    structure,
  });
  const resolvedStage = resolvedStructure?.stage || stage || null;
  const resolvedConsensusPhase =
    normalizeNonNegativeIntegerOrNull(consensusPhase) ??
    normalizeNonNegativeIntegerOrNull(issue?.consensusPhase);

  const [
    alternativeItems,
    leafItems,
    criteriaDocs,
    model,
    expertContext,
  ] = await Promise.all([
    serializeAlternativeItemsOrThrow({ issue, alternatives }),
    serializeLeafCriterionItemsOrThrow({ issue, leafCriteria }),
    loadCriteriaTreeDocs({ issue, criteria }),
    loadModelSummary({ issue, stage: resolvedStage }),
    loadExpertsAndWeights({ issue }),
  ]);

  const criteriaTree = serializeCriteriaTree({
    criteriaDocs,
    leafItems,
  });
  const criteriaWeightingCriteria =
    resolvedStage === EVALUATION_STAGES.CRITERIA_WEIGHTING
      ? (issue?.criteriaWeightingLevel === "parent"
          ? getOrderedParentCriteriaFromDocsOrThrow(criteriaDocs, { issueId: issue?._id })
          : leafItems)
      : [];
  const currentCollectiveEvaluations = isPlainObject(collectiveEvaluations)
    ? cloneSerializable(collectiveEvaluations, {})
    : {};
  const previousCollectiveEvaluations =
    await loadPreviousCollectiveEvaluations({
      issue,
      stage: resolvedStage,
      consensusPhase: resolvedConsensusPhase,
    });

  return {
    issue: {
      id: toIdString(issue?._id || issue?.id) || null,
      ...(issue?.inputContractVersion === 2 ? { inputContractVersion: 2 } : {}),
      name: typeof issue?.name === "string" ? issue.name : null,
      currentStage:
        typeof issue?.currentStage === "string" ? issue.currentStage : null,
      consensusPhase: resolvedConsensusPhase,
      isConsensus: issue?.isConsensus === true,
      consensusThreshold: normalizeFiniteNumberOrNull(issue?.consensusThreshold),
      consensusMaxPhases: normalizePositiveIntegerOrNull(issue?.consensusMaxPhases),
      criteriaWeightingLevel: issue?.criteriaWeightingLevel === "parent" ? "parent" : "leaf",
      criteriaWeightingSourceWeights: cloneSerializable(issue?.criteriaWeightingSourceWeights, null),
    },
    structure: {
      key: typeof resolvedStructure?.key === "string" ? resolvedStructure.key : null,
      stage: typeof resolvedStage === "string" ? resolvedStage : null,
    },
    model,
    modelParameters: cloneSerializable(issue?.modelParameters, {}),
    criteriaWeightingParameters: cloneSerializable(
      issue?.criteriaWeightingParameters,
      {}
    ),
    alternatives: alternativeItems,
    criteriaTree,
    leafCriteria: leafItems,
    criteriaWeightingCriteria: criteriaWeightingCriteria.map((criterion) => ({
      id: toIdString(criterion?._id || criterion?.id) || null,
      name: typeof criterion?.name === "string" ? criterion.name.trim() : "",
      type: typeof criterion?.type === "string" ? criterion.type : null,
    })),
    experts: expertContext.experts,
    criteriaWeights: resolveCriteriaWeights(issue),
    expertWeights: expertContext.expertWeights,
    consensus: {
      phase: resolvedConsensusPhase,
      maxPhases: normalizePositiveIntegerOrNull(issue?.consensusMaxPhases),
      threshold: normalizeFiniteNumberOrNull(issue?.consensusThreshold),
      currentCollectiveEvaluations,
      previousCollectiveEvaluations,
    },
  };
};
