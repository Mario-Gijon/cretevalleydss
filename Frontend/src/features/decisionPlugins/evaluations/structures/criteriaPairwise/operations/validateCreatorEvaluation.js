import { resolveCriteria } from "./criteriaPairwise";

export const validateCreatorEvaluation = ({
  decisionContext, evaluation, isValidValue = (value) => Number.isFinite(value) && value > 0,
  maximumCriteria = null,
}) => {
  const criteria = resolveCriteria({ decisionContext });
  if (maximumCriteria && criteria.length > maximumCriteria) {
    throw new Error(`This method supports up to ${maximumCriteria} criteria.`);
  }
  if (!Array.isArray(evaluation?.comparisons)) throw new Error("Criterion comparisons are required.");
  const ids = new Set(criteria.map(({ id }) => id));
  const pairs = new Set();
  for (const comparison of evaluation.comparisons) {
    const { criterionId, comparedCriterionId, value } = comparison ?? {};
    if (!ids.has(criterionId) || !ids.has(comparedCriterionId) || criterionId === comparedCriterionId ||
        !isValidValue(value)) throw new Error("A criterion comparison is invalid.");
    const pair = JSON.stringify([criterionId, comparedCriterionId].sort());
    if (pairs.has(pair)) throw new Error("A criterion pair was compared more than once.");
    pairs.add(pair);
  }
  if (pairs.size !== criteria.length * (criteria.length - 1) / 2) {
    throw new Error("Complete every criterion comparison before continuing.");
  }
};
