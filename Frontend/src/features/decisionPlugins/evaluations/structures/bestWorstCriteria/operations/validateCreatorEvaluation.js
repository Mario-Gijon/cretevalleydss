import { resolveCriteria } from "./resolveCriteria";
import { validateEvaluation } from "./validateEvaluation";

export const validateCreatorEvaluation = ({ decisionContext, evaluation }) => {
  const criteria = resolveCriteria({ decisionContext });
  const payload = validateEvaluation({ criteria, evaluation });
  if (!payload.bestCriterionId || !payload.worstCriterionId ||
      criteria.some(({ id }) => payload.bestToOthers[id] === "" || payload.othersToWorst[id] === "")) {
    throw new Error("Complete the best and worst criterion comparisons before continuing.");
  }
};
