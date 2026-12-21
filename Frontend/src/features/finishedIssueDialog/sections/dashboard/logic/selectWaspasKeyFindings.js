import { selectExecutionAlternativeEvaluationAnalysis } from "../../resultsAnalysis/logic/selectExecutionAlternativeEvaluationAnalysis.js";
export function selectWaspasKeyFindings(payload, execution) {
  const stage = selectExecutionAlternativeEvaluationAnalysis(payload, execution.key);
  const model = execution.requestSnapshot?.apiModelKey ?? execution.modelSpecificOutput?.apiModelKey
    ?? execution.model?.technical?.apiModelKey ?? stage?.apiModelKey;
  if (model !== "waspas") return null;
  const f = stage?.apiModelKey === "waspas" ? stage.analysis?.facts : null;
  const cards = f?.keyFindings, text = (v) => typeof v === "string" && v.trim().length > 0;
  if (f?.interpretationFormat === "waspas-report-v1" && f.available !== false && f.sourcePhase === execution.sourcePhase
    && Array.isArray(cards) && cards.length <= 3 && cards.every((c) => c && text(c.kind) && text(c.title) && text(c.text))
    && new Set(cards.map((c) => c.kind)).size === cards.length) return cards;
  return [];
}
