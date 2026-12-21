import { selectExecutionAlternativeEvaluationAnalysis } from "../../resultsAnalysis/logic/selectExecutionAlternativeEvaluationAnalysis.js";

export const selectVikorKeyFindings = (payload, execution) => {
  const stage = selectExecutionAlternativeEvaluationAnalysis(payload, execution.key);
  const modelKey = execution.requestSnapshot?.apiModelKey ?? execution.modelSpecificOutput?.apiModelKey
    ?? execution.model?.technical?.apiModelKey ?? stage?.apiModelKey;
  if (modelKey !== "vikor") return null;
  // Versioned findings are selected upstream. Legacy analysis without them
  // must not substitute ranking summaries or missing-evidence filler cards.
  return [];
};
