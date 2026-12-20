import { selectExecutionAlternativeEvaluationAnalysis } from "../../resultsAnalysis/logic/selectExecutionAlternativeEvaluationAnalysis.js";

const text = (value) => typeof value === "string" && value.trim().length > 0;

export const selectVikorKeyFindings = (payload, execution) => {
  const stage = selectExecutionAlternativeEvaluationAnalysis(payload, execution.key);
  const modelKey = execution.requestSnapshot?.apiModelKey ?? execution.modelSpecificOutput?.apiModelKey
    ?? execution.model?.technical?.apiModelKey ?? stage?.apiModelKey;
  if (modelKey !== "vikor") return null;
  const facts = stage?.apiModelKey === "vikor" ? stage.analysis?.facts : null;
  const cards = facts?.keyFindings;
  if (execution.sourcePhase === facts?.sourcePhase && Array.isArray(cards) && cards.length === 3
    && cards.every((card) => card && text(card.kind) && text(card.title) && text(card.text))
    && new Set(cards.map((card) => card.kind)).size === 3
    && new Set(cards.map((card) => card.text.trim())).size === 3) return cards;
  return [
    { kind: "flows", title: "S and R unavailable", text: "This saved summary does not verify group utility or individual regret." },
    { kind: "commitment", title: "Compromise unverified", text: "The saved evidence does not establish a compromise set." },
    { kind: "strategy", title: "Sensitivity unavailable", text: "The saved evidence cannot support a verified change in v." },
  ];
};
