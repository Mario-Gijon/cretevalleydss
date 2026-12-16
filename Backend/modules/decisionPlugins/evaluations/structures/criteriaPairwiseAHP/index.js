import { EVALUATION_STAGES } from "../../evaluationStages.js";
import { createCriteriaPairwiseHandlers } from "../criteriaPairwise/pairwiseHandlers.js";
import { remapCriteriaPairwiseCriterionIds } from "../criteriaPairwise/operations/remapCriterionIds.js";
import { isSaatyComparison } from "./saatyComparison.js";

// Keep the persisted manifest's structure key while sharing pairwise handling.
export const criteriaPairwiseAHPStructure = Object.freeze({
  key: "criteriaPairwiseAHP",
  stage: EVALUATION_STAGES.CRITERIA_WEIGHTING,
  ...createCriteriaPairwiseHandlers({ isValidValue: isSaatyComparison }),
  remapCriterionIds: remapCriteriaPairwiseCriterionIds,
});
