import { buildAlternativeRelationshipsHeatmap } from "./buildAlternativeRelationshipsHeatmap.js";

const executionDescriptor = (execution) => execution?.genericAnalysis?.visualizations?.find(
  (entry) => entry?.type === "alternativeRelationships",
);

const executionFacts = (execution) => execution?.genericAnalysis?.facts?.alternativeRelationships || {};

export const hasAlternativeRelationshipsVisualization = (executions = []) =>
  executions.some((execution) => {
    const phases = executionDescriptor(execution)?.phases;
    if (!Array.isArray(phases) || phases.length === 0) return false;
    if (executionFacts(execution).normalization?.degenerate === true) return true;
    return phases.some((phase) => Boolean(buildAlternativeRelationshipsHeatmap(phase)));
  });
