import { numericGeneralAnalysis } from "./numericGeneralAnalysis.js";
import { edasGeneralAnalysis } from "./edasGeneralAnalysis.js";
import { bordaGeneralAnalysis } from "./bordaGeneralAnalysis.js";

const snapshotKeys = new Set(["borda", "edas", "aras", "waspas", "marcos", "promethee_vi"]);
export const resolveAnalysisModelKey = (execution, payload) =>
  (snapshotKeys.has(execution?.requestSnapshot?.apiModelKey) ? execution.requestSnapshot.apiModelKey : null)
  ?? execution?.model?.technical?.apiModelKey
  ?? (execution?.model?.id && execution.model.id === payload?.models?.base?.id ? payload.models.base.technical?.apiModelKey : null)
  ?? execution?.modelSpecificOutput?.apiModelKey ?? null;

export function legacyGeneralAnalysis(analysis, execution, model) {
  if (["marcos", "waspas", "aras"].includes(model)) return numericGeneralAnalysis(analysis, execution, model);
  if (model === "edas") return edasGeneralAnalysis(analysis, execution);
  if (model === "borda") return bordaGeneralAnalysis(analysis, execution);
  return analysis;
}
