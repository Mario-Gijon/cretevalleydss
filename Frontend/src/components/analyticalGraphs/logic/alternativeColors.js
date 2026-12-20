import { ANALYTICAL_CHART_COLORS } from "../chartTheme.js";

export const NEUTRAL_ALTERNATIVE_COLOR = "#8b949e";
const validId = (id) => typeof id === "string" && id.length > 0 && !id.includes(",");

export function buildAlternativeColors(executions, descriptors) {
  const ids = new Set();
  const add = (id) => { if (validId(id)) ids.add(id); };
  const addIds = (values) => { if (Array.isArray(values)) values.forEach(add); };
  executions.forEach((execution) => addIds(execution?.rawOutput?.numericEvidence?.base?.alternativeIds));
  descriptors.forEach((descriptor) => {
    addIds(descriptor?.data?.categoryIds);
    (Array.isArray(descriptor?.data?.series) ? descriptor.data.series : []).forEach((series) =>
      (Array.isArray(series?.points) ? series.points : []).forEach((point) => {
        if (Array.isArray(point?.alternativeIds)) addIds(point.alternativeIds);
        else add(point?.id);
      }));
  });
  return Object.fromEntries([...ids].sort().map((id, index) => [id, ANALYTICAL_CHART_COLORS[index % ANALYTICAL_CHART_COLORS.length]]));
}

export const alternativeColor = (id, colors) => validId(id) && colors && Object.hasOwn(colors, id)
  ? colors[id] : NEUTRAL_ALTERNATIVE_COLOR;

export function alternativePointColor(point, colors) {
  if (Array.isArray(point?.alternativeIds)) {
    return point.alternativeIds.length === 1 ? alternativeColor(point.alternativeIds[0], colors) : NEUTRAL_ALTERNATIVE_COLOR;
  }
  return alternativeColor(point?.id, colors);
}
