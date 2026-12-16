import {
  EVALUATION_STAGES, getEvaluationStructureEntryForStage,
} from "../../decisionPlugins/evaluations/registry";
import { buildCriteriaWeightingDecisionContext } from "./createIssueCriteriaWeightingInitialization";

export const validateCreatorCriteriaWeighting = ({ config, models, criteria, leafCriteria }) => {
  if (config?.mode !== "creatorApiModel" || leafCriteria.length < 2) return null;
  const model = (Array.isArray(models) ? models : []).find((item) =>
    (config.criteriaWeightingModelId && String(item._id ?? item.id) === config.criteriaWeightingModelId) ||
    (config.criteriaWeightingModelKey && item.apiModelKey === config.criteriaWeightingModelKey));
  const structure = getEvaluationStructureEntryForStage({
    structureKey: model?.evaluationStructureKey, stage: EVALUATION_STAGES.CRITERIA_WEIGHTING,
  });
  if (!model || !structure?.buildInitialEvaluation) return "The selected weighting method is unavailable.";
  if (!structure.validateCreatorEvaluation) return null;
  try {
    const decisionContext = buildCriteriaWeightingDecisionContext({
      criteriaWeightingModel: model, structureEntry: structure,
      criteriaWeightingParameters: config.criteriaWeightingParameters ?? {},
      criteriaTree: criteria, leafCriteria,
    });
    structure.validateCreatorEvaluation({ decisionContext, evaluation: config.payload });
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : "The criteria preferences are invalid.";
  }
};
