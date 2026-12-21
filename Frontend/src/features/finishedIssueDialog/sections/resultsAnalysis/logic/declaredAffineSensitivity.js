// The declared metric is affine between its two recorded endpoints.
const finite = value => typeof value === "number" && Number.isFinite(value);

export function readDeclaredAffine(execution) {
  const stage = execution?.stageAnalyses?.alternativeEvaluation ?? execution?.alternativeEvaluationAnalysis;
  const facts = stage?.analysis?.facts, spec = facts?.affineSensitivity;
  if (!facts?.available || facts.sourcePhase !== execution?.sourcePhase || spec?.version !== 1
    || !finite(spec.parameter?.value) || spec.parameter.value < 0 || spec.parameter.value > 1
    || ![spec.parameter.label, spec.metric?.label, spec.metric?.name, spec.title, spec.description]
      .every(v => typeof v === "string" && v.trim())
    || !finite(spec.metric.min) || !finite(spec.metric.max) || spec.metric.min >= spec.metric.max
    || !["lower", "higher"].includes(spec.metric.preference)
    || !Array.isArray(spec.lines) || spec.lines.length < 2
    || new Set(spec.lines.map(l => l?.id)).size !== spec.lines.length) return null;
  const t = spec.parameter.value, { min, max } = spec.metric;
  if (spec.lines.some(l => !l || typeof l.id !== "string" || !l.id || typeof l.name !== "string" || !l.name.trim()
    || ![l.atZero, l.atOne, l.recorded].every(v => finite(v) && v >= min - 1e-12 && v <= max + 1e-12)
    || Math.abs((1 - t) * l.atZero + t * l.atOne - l.recorded) > 1e-10)) return null;
  const values = [...new Set([0, t, 1])].sort((a, b) => a - b);
  return { ...spec, alternatives: spec.lines, entries: values.map(x => ({
    weights: [x], scores: spec.lines.map(l => x === t ? l.recorded : x === 0 ? l.atZero : l.atOne),
  })) };
}
