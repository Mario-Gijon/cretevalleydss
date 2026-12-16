export const resolveCriteria = ({ decisionContext }) => {
  const criteria = decisionContext?.criteriaWeightingCriteria ?? decisionContext?.leafCriteria;
  if (!Array.isArray(criteria)) throw new Error("Criteria are unavailable.");
  const seen = new Set();
  return criteria.map((criterion) => {
    const id = typeof criterion?.id === "string" ? criterion.id.trim() : "";
    const name = typeof criterion?.name === "string" ? criterion.name.trim() : "";
    if (!id || !name || seen.has(id)) throw new Error("Criteria must have unique IDs and names.");
    seen.add(id);
    return { id, name };
  });
};

export const buildInitialEvaluation = ({ decisionContext }) => {
  resolveCriteria({ decisionContext });
  return { comparisons: [] };
};

export const buildPairs = (criteria) => criteria.flatMap((first, index) =>
  criteria.slice(index + 1).map((second) => ({ first, second })));

export const getComparison = (comparisons, firstId, secondId) => {
  const item = (Array.isArray(comparisons) ? comparisons : []).find((entry) =>
    (entry.criterionId === firstId && entry.comparedCriterionId === secondId) ||
    (entry.criterionId === secondId && entry.comparedCriterionId === firstId));
  if (!item || !Number.isFinite(item.value) || item.value <= 0) return null;
  return item.criterionId === firstId ? item.value : 1 / item.value;
};

export const updateComparison = (evaluation, firstId, secondId, value) => {
  const comparisons = (Array.isArray(evaluation?.comparisons) ? evaluation.comparisons : [])
    .filter((entry) => !((entry.criterionId === firstId && entry.comparedCriterionId === secondId) ||
      (entry.criterionId === secondId && entry.comparedCriterionId === firstId)));
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    comparisons.push({ criterionId: firstId, comparedCriterionId: secondId, value });
  }
  return { comparisons };
};

export const isCollectiveEvaluationUsable = ({ decisionContext, collectiveEvaluation }) => {
  try {
    const criteria = resolveCriteria({ decisionContext });
    const weights = collectiveEvaluation?.weightsByCriterion;
    return Boolean(weights && Object.keys(weights).length === criteria.length &&
      criteria.every(({ id }) => typeof weights[id] === "number" && Number.isFinite(weights[id]) && weights[id] >= 0) &&
      Math.abs(criteria.reduce((total, { id }) => total + weights[id], 0) - 1) <= 1e-6);
  } catch {
    return false;
  }
};
