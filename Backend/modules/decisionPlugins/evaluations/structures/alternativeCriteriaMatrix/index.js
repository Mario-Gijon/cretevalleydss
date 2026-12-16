import {
  EVALUATION_STAGES,
} from "../../evaluationStages.js";
import { getAlternativeCriteriaMatrixPayload } from "./alternativeCriteriaMatrix.get.js";
import { saveAlternativeCriteriaMatrixPayload } from "./alternativeCriteriaMatrix.save.js";
import { getObjectiveValuesOrThrow } from "../../../../issues/evaluations/objectiveDecisionContract.js";

export const alternativeCriteriaMatrixStructure = Object.freeze({
  key: "alternativeCriteriaMatrix",
  stage: EVALUATION_STAGES.ALTERNATIVE_EVALUATION,
  objectiveConfigurationContractVersions: Object.freeze([2]),
  objectiveExecutionContractVersions: Object.freeze([2]),
  prepareObjectiveExecution: getObjectiveValuesOrThrow,
  get: getAlternativeCriteriaMatrixPayload,
  save: saveAlternativeCriteriaMatrixPayload,
});
