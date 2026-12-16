import { validateCreatorEvaluation as validatePairwise } from "../criteriaPairwise/operations/validateCreatorEvaluation";
import { isSaatyComparison } from "./saatyScale";
import { EVALUATION_STAGES } from "../../evaluationStages";
import AHPView from "./AHPView";
import { buildInitialEvaluation, isCollectiveEvaluationUsable } from "../criteriaPairwise/operations/criteriaPairwise";

export const criteriaPairwiseAHPStructure = Object.freeze({
  key: "criteriaPairwiseAHP",
  stage: EVALUATION_STAGES.CRITERIA_WEIGHTING,
  displayLabel: "AHP pairwise criteria",
  View: AHPView,
  buildInitialEvaluation,
  validateCreatorEvaluation: (input) => validatePairwise({ ...input, isValidValue: isSaatyComparison, maximumCriteria: 15 }),
  isCollectiveEvaluationUsable,
});
