import { sameNumericSpace } from "./compareVisualizationScales.js";
import { buildRelationshipViews } from "./alternativeRelationshipViews.js";

// TOPSIS relationships use differences of stored closeness scores in [0, 1].
// Require the same numeric input and the same phases and alternative IDs.
export const compareRelationshipDetailScale = (executions) => {
  if (executions.length < 2 || executions.some((execution) => execution.modelApiKey !== "topsis")
    || !sameNumericSpace(executions)) return null;
  const views = executions.map(buildRelationshipViews);
  if (views.some((phases) => !phases.length || phases.some(({ view }) => !view?.map))) return null;
  const expectedIds = executions[0].rawOutput.numericEvidence.base.alternativeIds
    .map((id) => `${typeof id}:${id}`).sort().join("\0");
  if (views.some((phases) => phases.some(({ view }) =>
    view.map.alternatives.map((alternative) => alternative.key).sort().join("\0") !== expectedIds))) return null;
  const signature = (phases) => JSON.stringify(phases.map(({ phase, view }) => [
    phase.phase, view.map.alternatives.map((alternative) => alternative.key).sort(),
  ]).sort(([a], [b]) => a - b));
  if (views.some((phases) => signature(phases) !== signature(views[0]))) return null;
  return views.flatMap((phases) => phases.flatMap(({ view }) => view.map.pairs))
    .reduce((max, pair) => Math.max(max, pair.absolute), 0);
};
