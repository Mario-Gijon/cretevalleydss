import { buildAlternativeColors } from "../../../../../components/analyticalGraphs/logic/alternativeColors.js";

const numericBase = (execution) => {
  const promethee = execution?.rawOutput?.prometheeViRanking;
  if (promethee?.version === 1 && promethee.variant === "dss-diagonal-midpoint-net-flow-v1") return {
    alternativeIds: promethee.alternativeIds, criterionIds: promethee.criterionIds, matrix: promethee.matrix,
    parameters: promethee.parameters, model: "promethee_vi",
  };
  const marcos = execution?.rawOutput?.marcosRanking;
  if (marcos?.version === 1 && marcos.variant === "observed-ai-aai-continuous-v1") return {
    alternativeIds: marcos.alternativeIds, criterionIds: marcos.criterionIds, directions: marcos.directions,
    matrix: marcos.exactMatrix, weights: marcos.weights, model: "marcos",
  };
  const waspas = execution?.rawOutput?.waspasRanking;
  if (waspas?.version === 1 && waspas.variant === "dss-range-1-to-2-v1") return { alternativeIds: waspas.alternativeIds, criterionIds: waspas.criterionIds,
    directions: waspas.directions, matrix: waspas.exactMatrix, weights: waspas.weights, lambda: waspas.lambda, model: "waspas" };
  const aras = execution?.rawOutput?.arasRanking;
  return aras?.version === 1 ? { alternativeIds: aras.alternativeIds, criterionIds: aras.criterionIds,
    directions: aras.directions, matrix: aras.exactMatrix, model: "aras" } : execution?.rawOutput?.numericEvidence?.base;
};
export const sameNumericSpace = (executions) => {
  const bases = executions.map(numericBase);
  if (bases.some((base) => !base || !Array.isArray(base.matrix) || !base.matrix.length
    || !Array.isArray(base.alternativeIds) || !base.alternativeIds.length
    || !Array.isArray(base.criterionIds) || !base.criterionIds.length || (base.model !== "promethee_vi" && !Array.isArray(base.directions)))) return false;
  const signature = (base) => JSON.stringify([base.model ?? "topsis", base.alternativeIds, base.criterionIds, base.directions, base.matrix, base.weights, base.lambda, base.parameters]);
  return bases.every((base) => signature(base) === signature(bases[0]));
};

// Only TOPSIS quantities with an established common meaning receive shared axes.
export function compareVisualizationScales({ executions, entries }) {
  const descriptors = entries.map((entry) => entry.visualization).filter(Boolean);
  // Versioned descriptors may explicitly authorize a shared reference scale.
  // Missing or different references never inherit another execution's scale.
  if (descriptors.some(d => d.descriptorVersion === 1 && d.scale?.comparison)) {
    const first = descriptors[0], reference = first?.scale?.comparison;
    const matches = descriptors.length === entries.length && reference && descriptors.every(d =>
      d.descriptorVersion === 1 && d.type === first.type && d.scale?.kind === first.scale.kind
      && d.scale?.comparison?.method === reference.method && d.scale?.comparison?.reference === reference.reference
      && Number.isFinite(d.scale?.min) && Number.isFinite(d.scale?.max)
      && d.scale.min === first.scale.min && d.scale.max === first.scale.max);
    if (!matches) return { entries, warning: "These views use different references. Scales are shown independently." };
    const axis = first.type === "bar" ? (first.orientation === "horizontal" ? "xAxis" : "yAxis") : "scale";
    return { warning: null, entries: entries.map(entry => ({ ...entry, visualization: {
      ...entry.visualization, [axis]: { ...entry.visualization[axis], min: first.scale.min, max: first.scale.max },
    } })) };
  }
  const key = descriptors[0]?.key;
  const colorAlternatives = ["topsis-numeric-closeness", "topsis-numeric-ideal-distances"].includes(key);
  const colors = colorAlternatives ? buildAlternativeColors(executions, descriptors) : null;
  const coloredEntries = entries.map((entry) => !entry.visualization || !colorAlternatives ? entry : ({
    ...entry, visualization: { ...entry.visualization, alternativeColors: colors },
  }));
  const sameType = descriptors.length > 0 && descriptors.every((item) => item.key === key && item.type === descriptors[0].type);
  const comparable = sameType && sameNumericSpace(executions);
  if (!comparable) return { entries: coloredEntries, warning: "These views may use different inputs or units. Scales are shown independently." };
  let scale = null;
  if (key === "topsis-numeric-closeness") {
    scale = { valueAxis: { min: 0, max: 1 } };
  } else if (key === "topsis-collective-performance-profile") {
    scale = { scale: { min: 0, max: 1 } };
  } else if (key === "topsis-numeric-ideal-distances") {
    const values = descriptors.flatMap((d) => (d.data?.series || []).flatMap((s) => (s.points || []).flatMap((p) => [p.x, p.y]))).filter(Number.isFinite);
    const max = Math.max(0, ...values) || 1;
    scale = { xAxis: { min: 0, max }, yAxis: { min: 0, max } };
  } else if (key === "promethee-vi-criterion-flows") {
    scale = { scale: { min: -1, max: 1, center: 0 } };
  } else if (key === "promethee-vi-pairwise") {
    scale = { scale: { min: 0, max: 1 } };
  } else if (["waspas-components", "waspas-normalized-profile"].includes(key)) {
    if (key === "waspas-normalized-profile") scale = { scale: { min: 1, max: 2 } };
    else {
      const max = Math.max(1, ...descriptors.flatMap((d) => (d.data?.series || []).flatMap((s) => s.values || [])).filter(Number.isFinite));
      scale = { valueAxis: { min: 0, max: Math.max(2, max) } };
    }
  } else if (["topsis-positive-distance-contributions", "topsis-negative-distance-contributions", "aras-weighted-contributions", "marcos-weighted-contributions"].includes(key)) {
    const totals = descriptors.flatMap((d) => (d.data?.categories || []).map((_, i) =>
      (d.data?.series || []).reduce((sum, s) => sum + (Number.isFinite(s.values?.[i]) ? s.values[i] : 0), 0)));
    scale = { valueAxis: { min: 0, max: Math.max(0, ...totals) || 1 } };
  }
  if (!scale) return { entries: coloredEntries, warning: "A common scale is unavailable for this visualization." };
  return { warning: null, entries: coloredEntries.map((entry) => {
    if (!entry.visualization) return entry;
    const d = entry.visualization;
    const merged = { ...d };
    for (const [field, limits] of Object.entries(scale)) merged[field] = { ...d[field], ...limits };
    return { ...entry, visualization: merged };
  }) };
}

export function groupCorrespondingVisualizations(entries) {
  const identity = (visualization, index) => {
    const key = visualization.key || `unidentified-${index}-${visualization.type || "unknown"}`;
    const scope = visualization.scope;
    return scope?.dimension && scope?.id ? `${key}::${scope.dimension}:${scope.id}` : key;
  };
  const keys = new Map();
  entries.forEach(({ visualizations }) => (visualizations || []).forEach((v, index) => {
    const key = identity(v, index);
    if (!keys.has(key)) keys.set(key, v);
  }));
  return [...keys].map(([key, descriptor]) => ({
    key, descriptor, entries: entries.map(({ execution, visualizations }) => ({
      execution, visualization: (visualizations || []).find((v, index) => identity(v, index) === key) || null,
    })),
  }));
}
