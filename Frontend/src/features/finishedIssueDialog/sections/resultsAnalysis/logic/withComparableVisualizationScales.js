import { compareVisualizationScales } from "./compareVisualizationScales.js";
import { supportsLegacySharedScale } from "./legacyVisualizationAdapters.js";

const stages = ["criteriaWeighting", "alternativeEvaluation"];
const descriptors = (entry) => {
  const sections = entry?.analysis?.sections;
  if (Array.isArray(sections) && sections.some((section) => Array.isArray(section.visualizations))) {
    return sections.flatMap((section) => Array.isArray(section.visualizations) ? section.visualizations : []);
  }
  return Array.isArray(entry?.analysis?.visualizations) ? entry.analysis.visualizations : [];
};
const scopeMatches = (a, b) => a?.scope?.dimension === b?.scope?.dimension && a?.scope?.id === b?.scope?.id;

// Only the scale guard may authorize shared limits. Each descriptor stays in
// its originating execution and section.
export const withComparableVisualizationScales = (executions) => {
  if (executions.length < 2) return executions;
  const replacements = new Map();
  for (const stage of stages) {
    const candidates = executions.map((execution) => descriptors(execution.stageAnalyses?.[stage]
      ?? (stage === "alternativeEvaluation" ? execution.alternativeEvaluationAnalysis : null))
      .filter(descriptor => descriptor?.descriptorVersion === 1 || supportsLegacySharedScale(execution)));
    const visited = new Set();
    candidates.forEach((list) => list.forEach((descriptor) => {
      if (!descriptor?.key || visited.has(descriptor)) return;
      const matches = candidates.map((items) => items.find((item) => item?.key === descriptor.key
        && item.type === descriptor.type && scopeMatches(item, descriptor)));
      const entries = matches.flatMap((visualization, index) => visualization ? [{ execution: executions[index], visualization }] : []);
      if (entries.length < 2) return;
      const result = compareVisualizationScales({ executions: entries.map((entry) => entry.execution), entries });
      if (result.warning) return;
      result.entries.forEach((entry, index) => {
        const original = entries[index].visualization;
        visited.add(original);
        replacements.set(original, entry.visualization);
      });
    }));
  }
  const replace = (entry) => {
    if (!entry?.analysis) return entry;
    const analysis = entry.analysis;
    const replaceList = (list) => Array.isArray(list) ? list.map((item) => replacements.get(item) || item) : list;
    return { ...entry, analysis: { ...analysis,
      ...(analysis.visualizations && { visualizations: replaceList(analysis.visualizations) }),
      ...(Array.isArray(analysis.sections) && { sections: analysis.sections.map((section) => ({ ...section, visualizations: replaceList(section.visualizations) })) }),
    } };
  };
  return executions.map((execution) => {
    const stageAnalyses = { ...execution.stageAnalyses };
    for (const stage of stages) if (stageAnalyses[stage]) stageAnalyses[stage] = replace(stageAnalyses[stage]);
    return { ...execution, stageAnalyses, alternativeEvaluationAnalysis: stageAnalyses.alternativeEvaluation
      ?? replace(execution.alternativeEvaluationAnalysis) };
  });
};
