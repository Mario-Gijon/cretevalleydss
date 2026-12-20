import { selectExecutionAlternativeEvaluationAnalysis } from "../../resultsAnalysis/logic/selectExecutionAlternativeEvaluationAnalysis.js";

const isText = (value) => typeof value === "string" && value.trim().length > 0;
const distinct = (rows, key) => new Set(rows.map((row) => row[key].trim())).size === rows.length;

export const selectTopsisKeyFindings = (payload, execution, ranking) => {
  const stage = selectExecutionAlternativeEvaluationAnalysis(payload, execution.key);
  const modelKey = execution.requestSnapshot?.apiModelKey
    ?? execution.modelSpecificOutput?.apiModelKey
    ?? execution.model?.technical?.apiModelKey
    ?? stage?.apiModelKey;
  if (modelKey !== "topsis" || ranking.length === 0) return null;

  const facts = stage?.apiModelKey === "topsis" ? stage.analysis?.facts : null;
  const findings = facts?.keyFindings;
  if (execution.sourcePhase === facts?.sourcePhase && Array.isArray(findings) && findings.length === 3
      && findings.every((row) => row && isText(row.kind) && isText(row.title) && isText(row.text))
      && distinct(findings, "kind") && distinct(findings, "text")) {
    return findings;
  }

  // Older executions may not have the new snapshot yet. No request on render,
  // and do not infer missing expert or weight evidence from a missing summary.
  const leaders = ranking.filter((row) => row.position === ranking[0].position
    || (ranking[0].score !== null && row.score === ranking[0].score));
  const result = ranking.length === 1
    ? { title: "No head-to-head comparison", text: "There is no other alternative to compare with this result." }
    : leaders.length > 1
      ? { title: "No single winner", text: leaders.length === ranking.length
        ? "The ranking did not distinguish between the alternatives."
        : "More than one alternative shares first place under the ranking rule." }
      : { title: "How to read the lead", text: "First place reflects the combined evaluation, not necessarily first place on every criterion." };
  return [
    { kind: "recorded-result", ...result },
    { kind: "snapshot-limit", title: "Supporting detail unavailable",
      text: "This saved summary does not show which trade-offs or weight tests support the ranking." },
    { kind: "scope", title: "A comparison, not a guarantee",
      text: "The result compares the options as evaluated; it does not establish how they will perform in practice." },
  ];
};
