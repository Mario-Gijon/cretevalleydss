import { EVALUATION_STAGES } from "../../evaluationStages";
import AHPView from "./AHPView";
import { AHPResultDetails } from "./AHPConsistency";
import { buildInitialEvaluation, isCollectiveEvaluationUsable } from "../criteriaPairwise/operations/criteriaPairwise";

export const criteriaPairwiseAHPStructure = Object.freeze({
  key: "criteriaPairwiseAHP",
  stage: EVALUATION_STAGES.CRITERIA_WEIGHTING,
  displayLabel: "AHP pairwise criteria",
  View: AHPView,
  CreatorResultDetails: AHPResultDetails,
  buildInitialEvaluation,
  isCollectiveEvaluationUsable,
});
