import { createBadRequestError } from "../../../../../../utils/common/errors.js";
import { hasOwnKey, isPlainObject } from "../../../../../../utils/common/objects.js";
import { validateExpressionDomainEvaluationOrThrow } from "../../../../../expressionDomains/validateExpressionDomainEvaluation.js";

const normalizeEvaluationValueOrThrow = ({
  value,
  field,
  requireValue,
  expressionDomain,
}) => {
  if (value === undefined || value === null) {
    throw createBadRequestError("Matrix evaluation value is invalid.", {
      field,
    });
  }

  if (value === "") {
    if (requireValue) {
      throw createBadRequestError("All matrix evaluations must include a value for submit.", {
        field,
      });
    }

    return "";
  }

  return validateExpressionDomainEvaluationOrThrow({
    value,
    expressionDomain,
  });
};

const requireCanonicalShapeOrThrow = ({
  payload,
  alternatives,
  criteria,
}) => {
  const alternativeIds = alternatives.map((alternative) => alternative.id);
  const criterionIds = criteria.map((criterion) => criterion.id);
  const unknownAlternativeKeys = Object.keys(payload).filter(
    (alternativeId) => !alternativeIds.includes(alternativeId)
  );

  if (unknownAlternativeKeys.length > 0) {
    throw createBadRequestError("payload contains unknown alternative rows", {
      field: "payload",
    });
  }

  for (const alternative of alternatives) {
    if (!hasOwnKey(payload, alternative.id)) {
      throw createBadRequestError("payload is missing an alternative row.", {
        field: `payload.${alternative.id}`,
      });
    }

    const rowPayload = payload[alternative.id];

    if (!isPlainObject(rowPayload)) {
      throw createBadRequestError("Alternative criteria row must be an object.", {
        field: `payload.${alternative.id}`,
      });
    }

    const unknownCriterionKeys = Object.keys(rowPayload).filter(
      (criterionId) => !criterionIds.includes(criterionId)
    );

    if (unknownCriterionKeys.length > 0) {
      throw createBadRequestError("Alternative criteria row contains unknown criterion cells.", {
        field: `payload.${alternative.id}`,
      });
    }

    for (const criterion of criteria) {
      if (criterion.evaluationMode !== "objective" && !hasOwnKey(rowPayload, criterion.id)) {
        throw createBadRequestError("Alternative criteria row is missing a criterion cell.", {
          field: `payload.${alternative.id}.${criterion.id}`,
        });
      }
    }
  }
};

export const normalizeAlternativeCriteriaMatrix = ({
  payload,
  alternatives,
  criteria,
  requireValue,
}) => {
  if (!isPlainObject(payload)) {
    throw createBadRequestError("payload must be an object", {
      field: "payload",
    });
  }

  requireCanonicalShapeOrThrow({
    payload,
    alternatives,
    criteria,
  });

  const normalizedPayload = {};

  for (const alternative of alternatives) {
    const alternativeRow = payload[alternative.id];

    normalizedPayload[alternative.id] = {};

    for (const criterion of criteria) {
      if (criterion.evaluationMode === "objective") {
        const source = criterion.gisObjective;
        const cells = (source?.values || []).filter((item) => item.alternativeId === alternative.id);
        const cell = cells[0];
        if (source?.evaluationMode !== "objective" || cells.length !== 1
          || cell.status !== "available" || cell.evaluationEligible !== true
          || !Number.isFinite(cell.evaluationValue) || !source.unit || cell.unit !== source.unit) {
          throw createBadRequestError("Verified objective snapshot is incomplete.", {
            field: `payload.${alternative.id}.${criterion.id}`,
          });
        }
        if (hasOwnKey(alternativeRow, criterion.id)
          && alternativeRow[criterion.id] !== ""
          && alternativeRow[criterion.id] !== cell.evaluationValue) {
          throw createBadRequestError("Objective measurements cannot be changed.", {
            code: "OBJECTIVE_VALUE_MISMATCH", field: `payload.${alternative.id}.${criterion.id}`,
          });
        }
        // Measurements are common to all experts and remain in the Issue snapshot.
        continue;
      }
      const gisObjective = criterion.gisObjective;
      const gisValue = gisObjective?.values?.find((item) => item.alternativeId === alternative.id);
      const hasCellAutomationFlag = typeof gisValue?.autoEvaluation === "boolean";
      const cellAutoEvaluation = hasCellAutomationFlag
        ? gisValue.autoEvaluation
        : gisObjective?.autoEvaluation === true;
      const objectiveValue = cellAutoEvaluation ? gisValue : null;
      if (cellAutoEvaluation
        && (!objectiveValue || objectiveValue.status !== "available" || !Number.isFinite(objectiveValue.value))) {
        throw createBadRequestError("Verified GIS objective data is incomplete.", {
          field: `payload.${alternative.id}.${criterion.id}`,
        });
      }
      normalizedPayload[alternative.id][criterion.id] = normalizeEvaluationValueOrThrow({
        value: objectiveValue ? objectiveValue.value : alternativeRow[criterion.id],
        field: `payload.${alternative.id}.${criterion.id}`,
        requireValue,
        expressionDomain: criterion.expressionDomain,
      });
    }
  }

  return normalizedPayload;
};
