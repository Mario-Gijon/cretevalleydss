import { ANALYTICAL_CHART_COLORS } from "../../../../../components/analyticalGraphs/chartTheme.js";

const markers = ["circle", "rect", "triangle", "rectRot", "star", "crossRot"];

// Use the problem's IDs, independent of rank and of the selected execution.
export function buildAlternativeStyles(ids = []) {
  const ordered = [...new Set(ids.filter((id) => typeof id === "string" || Number.isFinite(id)))]
    .sort((a, b) => String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);
  return new Map(ordered.map((id, index) => [id, {
    color: ANALYTICAL_CHART_COLORS[index % ANALYTICAL_CHART_COLORS.length],
    marker: markers[Math.floor(index / ANALYTICAL_CHART_COLORS.length) % markers.length],
  }]));
}
