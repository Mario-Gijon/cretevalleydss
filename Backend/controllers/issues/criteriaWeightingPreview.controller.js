import {
  loadCriteriaWeightingApiModelContextOrThrow,
  previewCreatorCriteriaWeighting,
} from "../../modules/issues/creation/initialCriteriaWeights/runCriteriaWeightApiModel.js";
import { createBadRequestError } from "../../utils/common/errors.js";
import { isPlainObject } from "../../utils/common/objects.js";
import { sendSuccess } from "../../utils/common/responses.js";

export const previewCriteriaWeighting = async (req, res) => {
  const { criteria, config } = req.body ?? {};
  if (!isPlainObject(config) || typeof config.criteriaWeightingModelKey !== "string" ||
      !config.criteriaWeightingModelKey.trim() || !Array.isArray(criteria) || !criteria.length) {
    throw createBadRequestError("A model and criteria are required for weighting");
  }
  const seen = new Set();
  const leafCriteria = criteria.map((criterion) => {
    if (!isPlainObject(criterion) || typeof criterion.id !== "string" ||
        typeof criterion.name !== "string" || !criterion.id.trim() ||
        !criterion.name.trim() || seen.has(criterion.id.trim())) {
      throw createBadRequestError("Criteria must have unique identifiers and names");
    }
    seen.add(criterion.id.trim());
    return { id: criterion.id.trim(), name: criterion.name.trim(), type: criterion.type ?? null };
  });
  const context = await loadCriteriaWeightingApiModelContextOrThrow({
    resolvedConfig: { criteriaWeightingModelKey: config.criteriaWeightingModelKey.trim() },
    criteriaWeightingParameters: config.criteriaWeightingParameters ?? {},
    leafCriteria,
  });
  if (!context.criteriaWeightingRuntime.supportsCreatorCriteriaWeighting) {
    throw createBadRequestError("This weighting method is unavailable during issue creation");
  }
  const result = await previewCreatorCriteriaWeighting({
    payload: config.payload, leafCriteria,
    criteriaWeightingModel: context.criteriaWeightingModel,
    criteriaWeightingRuntime: context.criteriaWeightingRuntime,
    criteriaWeightingParameters: context.normalizedCriteriaWeightingParameters,
  });
  return sendSuccess(res, "Criteria weights computed", result);
};
