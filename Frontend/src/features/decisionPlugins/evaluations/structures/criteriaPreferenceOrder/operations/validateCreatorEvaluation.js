import { resolveCriteria } from "./resolveCriteria";
import { resolvePreferenceOrder } from "./resolvePreferenceOrder";

export const validateCreatorEvaluation = ({ decisionContext, evaluation }) => {
  const criteria = resolveCriteria({ decisionContext });
  const result = resolvePreferenceOrder({ criteria, evaluation });
  if (result.error) throw new Error(result.error);
  if (result.unrankedCriteria.length) {
    throw new Error("Rank every criterion before continuing.");
  }
};
