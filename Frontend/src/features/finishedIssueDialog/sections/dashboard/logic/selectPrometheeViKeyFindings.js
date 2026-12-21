import { selectExecutionAlternativeEvaluationAnalysis } from "../../resultsAnalysis/logic/selectExecutionAlternativeEvaluationAnalysis.js";
export function selectPrometheeViKeyFindings(payload, execution) {
  const stage=selectExecutionAlternativeEvaluationAnalysis(payload,execution.key);
  const model=execution.requestSnapshot?.apiModelKey ?? execution.modelSpecificOutput?.apiModelKey
    ?? execution.model?.technical?.apiModelKey ?? stage?.apiModelKey;
  if (model!=="promethee_vi") return null;
  const f=stage?.apiModelKey===model ? stage.analysis?.facts : null, cards=f?.keyFindings;
  const text=(v) => typeof v==="string" && v.trim().length>0;
  if (f?.interpretationFormat==="promethee_vi-report-v1" && (f.sourcePhase===execution.sourcePhase || f.available===false)
    && Array.isArray(cards) && cards.length===3 && cards.every((c) => c && text(c.kind) && text(c.title) && text(c.text))
    && new Set(cards.map((c) => c.kind)).size===3) return cards;
  return [
    {kind:"evidence",title:"Saved evidence is limited",text:"The stored result does not verify the reference flows."},
    {kind:"scope",title:"Recorded order",text:"The saved ranking remains available as recorded."},
    {kind:"limits",title:"Sensitivity unavailable",text:"Changes along the weight path cannot be established from this evidence."}
  ];
}
