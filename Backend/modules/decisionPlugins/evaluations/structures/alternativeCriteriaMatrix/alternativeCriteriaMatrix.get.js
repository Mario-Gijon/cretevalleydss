import { buildEmptyAlternativeCriteriaMatrix } from "./operations/buildEmptyAlternativeCriteriaMatrix.js";
import { normalizeAlternativeCriteriaMatrix } from "./operations/normalizeAlternativeCriteriaMatrix.js";

export const getAlternativeCriteriaMatrixPayload = async ({
  payload,
  decisionContext,
}) => {
  const alternatives = decisionContext.alternatives;
  const criteria = decisionContext.leafCriteria;
  const resolvedPayload = payload === null || payload === undefined
    ? buildEmptyAlternativeCriteriaMatrix({
      alternatives,
      criteria,
    })
    : payload;
  return normalizeAlternativeCriteriaMatrix({
    payload: resolvedPayload,
    alternatives,
    criteria,
    requireValue: false,
  });
};
