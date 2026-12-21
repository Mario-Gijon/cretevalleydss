import { selectExecutionAlternativeEvaluationAnalysis } from "../../resultsAnalysis/logic/selectExecutionAlternativeEvaluationAnalysis.js";

export function selectBordaKeyFindings(payload, execution) {
  const stage = selectExecutionAlternativeEvaluationAnalysis(payload, execution.key);
  const modelKey = execution.requestSnapshot?.apiModelKey ?? execution.modelSpecificOutput?.apiModelKey
    ?? execution.model?.technical?.apiModelKey ?? stage?.apiModelKey;
  if (modelKey !== "borda") return null;
  const facts = stage?.apiModelKey === "borda" ? stage.analysis?.facts : null;
  const cards = facts?.keyFindings;
  const text = (value) => typeof value === "string" && value.trim().length > 0;
  if (["borda-report-v1", "borda-report-v2"].includes(facts?.interpretationFormat) && facts.sourcePhase === execution.sourcePhase
    && Array.isArray(cards) && cards.length === 3 && cards.every((c) => c && text(c.kind) && text(c.title) && text(c.text))
    && new Set(cards.map((c) => c.kind)).size === 3) return cards;
  return [
    { kind: "evidence", title: "Saved evidence is limited", text: "The saved result does not verify how criterion positions were assigned." },
    { kind: "method", title: "How points work", text: "Borda adds points from criterion positions without criterion weights." },
    { kind: "scope", title: "Reading the result", text: "The recorded order is available, but criterion contributions cannot be established from this evidence." },
  ];
}
