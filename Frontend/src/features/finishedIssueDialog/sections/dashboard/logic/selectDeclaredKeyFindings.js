// Versioned findings belong to the selected execution and phase.
export function selectDeclaredKeyFindings(payload, execution) {
  const stages = payload?.resultsAnalysis?.executions?.find(e => e.executionKey === execution.key)?.stageAnalyses;
  const facts = stages?.alternativeEvaluation?.analysis?.facts;
  if (facts?.keyFindingsVersion !== 1) return null;
  const cards = facts.keyFindings;
  if (facts.sourcePhase !== execution.sourcePhase || !Array.isArray(cards) || cards.length > 3
    || !cards.every(c => c && [c.kind, c.title, c.text].every(v => typeof v === "string" && v.trim()))
    || new Set(cards.map(c => c.kind)).size !== cards.length
    || new Set(cards.map(c => c.text.trim())).size !== cards.length) return [];
  return cards;
}
