import { selectBordaDecoration } from "../../dashboard/logic/selectBordaEvidence.js";

// Generic ranking prose assumes ordinal rows establish a lead. Borda's
// provider also emits ordinal rows when criterion values or totals are tied.
export function bordaGeneralAnalysis(analysis, execution) {
  if (!analysis) return analysis;
  const verified = Boolean(selectBordaDecoration(execution, execution.ranking));
  const excludedHeadings = new Set(["Overall outcome", ...(verified ? [] : ["Alternative relationships", "Decision process"])]);
  const interpretation = typeof analysis.interpretation === "string"
    ? analysis.interpretation.split(/(?=^### )/m).filter((section) => {
      const heading = section.match(/^### ([^\n]+)/)?.[1];
      return !excludedHeadings.has(heading) && (verified || ["Consensus", "Participation records"].includes(heading));
    }).join("").trim()
    : analysis.interpretation;
  const rankingViews = new Set(["alternativeRelationships", "rankingEvolution", "rankingStability", "rankingAgreement"]);
  return { ...analysis, interpretation,
    visualizations: Array.isArray(analysis.visualizations) && !verified
      ? analysis.visualizations.filter((v) => !rankingViews.has(v?.type)) : analysis.visualizations };
}
