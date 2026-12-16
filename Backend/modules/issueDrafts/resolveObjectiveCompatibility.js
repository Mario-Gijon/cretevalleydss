import { IssueModel } from "../../models/IssueModels.js";
import { isValidObjectIdLike } from "../../utils/common/mongoose.js";
import { EVALUATION_STRUCTURE_REGISTRY } from "../decisionPlugins/evaluations/evaluationStructureRegistry.js";
import { buildObjectiveCompatibilityPreview, summarizeObjectiveMatrix } from "../gisIntegration/resolveObjectiveCriterionContract.js";

export async function resolveDraftObjectiveCompatibility({ wizard, alternatives, resolved }) {
  const modelId = wizard.selectedModel?._id ?? wizard.selectedModel?.id;
  const model = isValidObjectIdLike(modelId) ? await IssueModel.findById(modelId).lean() : null;
  const structure = model && EVALUATION_STRUCTURE_REGISTRY[model.evaluationStructureKey];
  const criteria = buildObjectiveCompatibilityPreview({ criteria: wizard.criteria, alternatives, resolved, model, structure });
  return { contractVersion: 2, modelId: modelId ? String(modelId) : null,
    criteria, warnings: summarizeObjectiveMatrix(criteria) };
}
