import { selectMarcosDecoration } from "../../dashboard/logic/selectMarcosEvidence.js";
import { selectWaspasDecoration } from "../../dashboard/logic/selectWaspasEvidence.js";
import { selectNumericDecoration } from "../../dashboard/logic/selectNumericDecoration.js";

// Older EDAS runs lack exact score evidence. Do not infer a winner from ordinal rows.
export function numericGeneralAnalysis(analysis, execution, model) {
  if (!analysis) return analysis;
  const verified = Boolean(model === "marcos" ? selectMarcosDecoration(execution, execution.ranking) : model === "waspas" ? selectWaspasDecoration(execution, execution.ranking) : selectNumericDecoration(execution, execution.ranking, model));
  const omitted = new Set(["Overall outcome", ...(verified ? [] : ["Alternative relationships", "Decision process"])]);
  const interpretation = typeof analysis.interpretation === "string"
    ? analysis.interpretation.split(/(?=^### )/m).filter((section) => {
      const heading = section.match(/^### ([^\n]+)/)?.[1];
      return !omitted.has(heading) && (verified || ["Consensus", "Participation records"].includes(heading));
    }).join("").trim() : analysis.interpretation;
  const rankingViews = new Set(["alternativeRelationships", "rankingEvolution", "rankingStability", "rankingAgreement"]);
  return { ...analysis, interpretation, visualizations: Array.isArray(analysis.visualizations) && !verified
    ? analysis.visualizations.filter((v) => !rankingViews.has(v?.type)) : analysis.visualizations };
}
