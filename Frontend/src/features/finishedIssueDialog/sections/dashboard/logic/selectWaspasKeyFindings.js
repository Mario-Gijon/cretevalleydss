import { selectExecutionAlternativeEvaluationAnalysis } from "../../resultsAnalysis/logic/selectExecutionAlternativeEvaluationAnalysis.js";
export function selectWaspasKeyFindings(payload, execution) {
  const stage = selectExecutionAlternativeEvaluationAnalysis(payload, execution.key);
  const model = execution.requestSnapshot?.apiModelKey ?? execution.modelSpecificOutput?.apiModelKey
    ?? execution.model?.technical?.apiModelKey ?? stage?.apiModelKey;
  if (model !== "waspas") return null;
  const f = stage?.apiModelKey === "waspas" ? stage.analysis?.facts : null;
  const cards = f?.keyFindings, text = (v) => typeof v === "string" && v.trim().length > 0;
  if (f?.interpretationFormat === "waspas-report-v1" && (f.sourcePhase === execution.sourcePhase || f.available === false)
    && Array.isArray(cards) && cards.length === 3 && cards.every((c) => c && text(c.kind) && text(c.title) && text(c.text))
    && new Set(cards.map((c) => c.kind)).size === 3) return cards;
  return [
    { kind: "evidence", title: "Saved evidence is limited", text: "The stored result does not verify the sum and product components." },
    { kind: "scope", title: "Recorded order", text: "The saved ranking remains available as recorded." },
    { kind: "limits", title: "Sensitivity unavailable", text: "Changes to the balance or weights cannot be established from this evidence." },
  ];
}
