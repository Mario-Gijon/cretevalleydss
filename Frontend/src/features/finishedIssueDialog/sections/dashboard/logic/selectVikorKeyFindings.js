import { selectExecutionAlternativeEvaluationAnalysis } from "../../resultsAnalysis/logic/selectExecutionAlternativeEvaluationAnalysis.js";
import { describeVikorResult, describeVikorStrategy, vikorFindingCards } from "../../resultsAnalysis/logic/vikorPresentation.js";

export const selectVikorKeyFindings = (payload, execution) => {
  const stage = selectExecutionAlternativeEvaluationAnalysis(payload, execution.key);
  const modelKey = execution.requestSnapshot?.apiModelKey ?? execution.modelSpecificOutput?.apiModelKey
    ?? execution.model?.technical?.apiModelKey ?? stage?.apiModelKey;
  if (modelKey !== "vikor") return null;
  const facts = stage?.apiModelKey === "vikor" ? stage.analysis?.facts : null;
  return vikorFindingCards(describeVikorResult(facts, execution), describeVikorStrategy(stage, execution));
};
