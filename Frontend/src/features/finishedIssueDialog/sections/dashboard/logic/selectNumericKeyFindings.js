import { selectExecutionAlternativeEvaluationAnalysis } from "../../resultsAnalysis/logic/selectExecutionAlternativeEvaluationAnalysis.js";

export function selectNumericKeyFindings(payload, execution, target) {
  const stage = selectExecutionAlternativeEvaluationAnalysis(payload, execution.key);
  const model = execution.requestSnapshot?.apiModelKey ?? execution.modelSpecificOutput?.apiModelKey
    ?? execution.model?.technical?.apiModelKey ?? stage?.apiModelKey;
  if (model !== target) return null;
  const facts = stage?.apiModelKey === target ? stage.analysis?.facts : null;
  const cards = facts?.keyFindings, text = (v) => typeof v === "string" && v.trim().length > 0;
  if (facts?.interpretationFormat === target + "-report-v1" && (facts.sourcePhase === execution.sourcePhase || facts.available === false)
    && Array.isArray(cards) && cards.length === 3 && cards.every((c) => c && text(c.kind) && text(c.title) && text(c.text))
    && new Set(cards.map((c) => c.kind)).size === 3) return cards;
  return [
    { kind: "evidence", title: "Saved evidence is limited", text: target === "edas" ? "The stored result does not verify distances from the average." : "The stored result does not verify the ideal comparison." },
    { kind: "scope", title: "Recorded order", text: "The saved ranking remains available as recorded." },
    { kind: "limits", title: "Criterion contributions", text: "Criterion contributions cannot be established from this evidence." },
  ];
}
