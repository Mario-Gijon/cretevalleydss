export function hasVerifiedExecutionReport(execution, entry) {
  const { facts, interpretation } = entry?.analysis ?? {};
  return facts?.interpretationPresentation === "verifiedMarkdownV1" &&
    facts.interpretationScope === "execution" && facts.available === true &&
    facts.sourcePhase === execution.sourcePhase &&
    typeof interpretation === "string" && interpretation.trim().length > 0;
}

export const showGeneralInterpretation = (execution, general) =>
  !["borda", "edas", "waspas"].includes(execution.modelApiKey) || Boolean(general?.trim());

export const useGeneralReportStyle = (execution, report) => Boolean(report || execution.modelApiKey === "edas");

export function splitLegacyMarkdownReport(analysis) {
  if (analysis?.facts?.interpretationFormat !== "topsis-report-v1" || typeof analysis.interpretation !== "string") return null;
  const heading = "\n\n### Alternative evaluation\n\n", index = analysis.interpretation.indexOf(heading);
  if (!analysis.interpretation.startsWith("### General\n\n")) return null;
  if (index < 0) return { general: analysis.interpretation.slice("### General\n\n".length), alternativeEvaluation: "" };
  return { general: analysis.interpretation.slice("### General\n\n".length, index),
    alternativeEvaluation: analysis.interpretation.slice(index + heading.length) };
}

// Older saved reports retain their original presentation and evidence checks.
export function interpretationPresentation(execution, stage, entry, report) {
  const model = entry?.apiModelKey ?? execution.modelApiKey;
  const alternative = stage === "alternativeEvaluation";
  const facts = entry?.analysis?.facts;
  const matches = format => facts?.interpretationFormat === format
    && (facts.available === false || facts.sourcePhase === execution.sourcePhase);
  const vikor = alternative && model === "vikor";
  const borda = alternative && model === "borda";
  const edas = alternative && model === "edas";
  const waspas = alternative && model === "waspas";
  const promethee = alternative && model === "promethee_vi";
  const declared = alternative && facts?.interpretationPresentation === "verifiedMarkdownV1";
  let interpretation;
  if (declared) interpretation = facts.available === false || facts.sourcePhase === execution.sourcePhase
    ? entry.analysis.interpretation : "The saved evidence does not verify this analysis. Its recorded result remains available.";
  else if (waspas) interpretation = matches("waspas-report-v1") ? entry.analysis.interpretation
    : "The saved execution does not verify the sum and product components. Its recorded ranking remains available.";
  else if (promethee) interpretation = matches("promethee_vi-report-v1") ? entry.analysis.interpretation
    : "The saved execution does not verify the reference flows. Its recorded ranking remains available.";
  else if (edas) interpretation = matches("edas-report-v1") ? entry.analysis.interpretation
    : "The saved execution does not verify distances from the average. Its recorded ranking remains available.";
  else if (borda) interpretation = ["borda-report-v1", "borda-report-v2"].includes(facts?.interpretationFormat)
    && facts.sourcePhase === execution.sourcePhase ? entry.analysis.interpretation
    : "The saved execution does not verify criterion positions. Its recorded order remains available, but criterion contributions cannot be established.";
  else interpretation = (alternative ? report?.alternativeEvaluation : null) ?? entry?.analysis?.interpretation;
  return { interpretation, renderer: vikor && !declared ? "structuredCompromise" : "markdown",
    reportStyle: alternative && Boolean(report || edas || waspas || declared || promethee) };
}
