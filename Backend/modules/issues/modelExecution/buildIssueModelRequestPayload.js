import { getOrderedAlternativeAndCriterionNames } from "../evaluations/evaluationStructureData.js";
import { toIdString } from "../../../utils/common/ids.js";
import { EVALUATION_STAGES } from "../../decisionPlugins/evaluations/evaluationStages.js";
import { normalizeEvaluationsPayload } from "./normalizeEvaluationsPayload.js";

export const buildIssueModelRequestPayload = async ({
  issue,
  structureKey,
  evaluations,
  phase,
  expertWeightsByExpertId = null,
}) => {
  const { alternatives, criteria } =
    await getOrderedAlternativeAndCriterionNames({ issue });

  return {
    modelParameters: issue.modelParameters,
    evaluations: normalizeEvaluationsPayload(evaluations, expertWeightsByExpertId),
    context: {
      issue: {
        id: toIdString(issue._id),
        name: issue.name,
        ...(issue.inputContractVersion === 2 ? { inputContractVersion: 2 } : {}),
        consensusThreshold:
          typeof issue.consensusThreshold === "number" &&
          Number.isFinite(issue.consensusThreshold)
            ? issue.consensusThreshold
            : null,
        consensusMaxPhases:
          Number.isInteger(issue.consensusMaxPhases) && issue.consensusMaxPhases > 0
            ? issue.consensusMaxPhases
            : null,
      },
      alternatives: alternatives.map((alternative) => ({
        id: toIdString(alternative._id),
        name: alternative.name,
        description: alternative.description || null,
      })),
      criteria: criteria.map((criterion) => ({
        id: toIdString(criterion._id),
        name: criterion.name,
        description: criterion.description || null,
        type: criterion.type,
        expressionDomain: criterion.expressionDomain,
        ...(issue.inputContractVersion === 2 ? {
          evaluationMode: criterion.evaluationMode,
          ...(criterion.objective ? { objectiveValues: criterion.objective.values, unit: criterion.objective.unit } : {}),
        } : {}),
      })),
      consensusPhase: phase,
      previousStageResult: null,
      structure: {
        key: structureKey,
        stage: EVALUATION_STAGES.ALTERNATIVE_EVALUATION,
      },
    },
  };
};
