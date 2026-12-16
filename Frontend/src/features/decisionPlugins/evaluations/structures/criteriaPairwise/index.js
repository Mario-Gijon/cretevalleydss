import { validateCreatorEvaluation } from "./operations/validateCreatorEvaluation";
import { EVALUATION_STAGES } from "../../evaluationStages";
import CriteriaPairwiseView from "./CriteriaPairwiseView";
import { buildInitialEvaluation, isCollectiveEvaluationUsable } from "./operations/criteriaPairwise";

export const criteriaPairwiseStructure = Object.freeze({
  key: "criteriaPairwise",
  stage: EVALUATION_STAGES.CRITERIA_WEIGHTING,
  displayLabel: "Pairwise criteria",
  View: CriteriaPairwiseView,
  buildInitialEvaluation,
  validateCreatorEvaluation,
  isCollectiveEvaluationUsable,
});
