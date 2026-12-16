import { createBadRequestError } from "../../../../../../utils/common/errors.js";
import { isPlainObject } from "../../../../../../utils/common/objects.js";
import { normalizeNonEmptyString } from "../../../../../../utils/common/strings.js";
import { resolveCriteria } from "./resolveCriteria.js";

export const isPositiveComparison = (value) =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

export const normalizePayload = ({
  payload, decisionContext, requireValue, isValidValue = isPositiveComparison,
}) => {
  const criteria = resolveCriteria({ decisionContext });
  if (!isPlainObject(payload) || Object.keys(payload).length !== 1 || !Array.isArray(payload.comparisons)) {
    throw createBadRequestError("Pairwise criteria payload must contain a comparisons array", { field: "payload.comparisons" });
  }
  const order = new Map(criteria.map(({ id }, index) => [id, index]));
  const seen = new Set();
  const comparisons = payload.comparisons.map((item, index) => {
    const field = `payload.comparisons[${index}]`;
    if (!isPlainObject(item) || Object.keys(item).length !== 3 ||
        !Object.hasOwn(item, "criterionId") || !Object.hasOwn(item, "comparedCriterionId") || !Object.hasOwn(item, "value")) {
      throw createBadRequestError("A comparison requires two criterion IDs and a value", { field });
    }
    const criterionId = normalizeNonEmptyString(item.criterionId);
    const comparedCriterionId = normalizeNonEmptyString(item.comparedCriterionId);
    if (!order.has(criterionId) || !order.has(comparedCriterionId) || criterionId === comparedCriterionId) {
      throw createBadRequestError("Comparison must reference two different current criteria", { field });
    }
    const pair = JSON.stringify([criterionId, comparedCriterionId].sort());
    if (seen.has(pair)) throw createBadRequestError("Duplicate criterion comparison", { field });
    seen.add(pair);
    if (!isValidValue(item.value)) throw createBadRequestError("Invalid comparison value", { field: `${field}.value` });
    return { criterionId, comparedCriterionId, value: item.value };
  });
  const required = criteria.length * (criteria.length - 1) / 2;
  if (requireValue && comparisons.length !== required) {
    throw createBadRequestError("Every criterion pair must be compared before submitting", { field: "payload.comparisons" });
  }
  comparisons.sort((a, b) => order.get(a.criterionId) - order.get(b.criterionId) ||
    order.get(a.comparedCriterionId) - order.get(b.comparedCriterionId));
  return { comparisons };
};
