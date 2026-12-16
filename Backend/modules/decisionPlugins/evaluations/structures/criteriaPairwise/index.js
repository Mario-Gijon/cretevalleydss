import { EVALUATION_STAGES } from "../../evaluationStages.js";
import { createCriteriaPairwiseHandlers } from "./pairwiseHandlers.js";
import { remapCriteriaPairwiseCriterionIds } from "./operations/remapCriterionIds.js";

export const criteriaPairwiseStructure = Object.freeze({
  key: "criteriaPairwise",
  stage: EVALUATION_STAGES.CRITERIA_WEIGHTING,
  ...createCriteriaPairwiseHandlers(),
  remapCriterionIds: remapCriteriaPairwiseCriterionIds,
});
