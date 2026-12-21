// The server repeats validation and canonicalization before calculating or saving.
const unit = (v) => Number.isFinite(v) && v >= 0 && v <= 1;
export const equalWeights = (a, b) => Array.isArray(a) && Array.isArray(b)
  && a.length === b.length && a.every((w, i) => w === b[i]);

export function canonicalVikorWeights(values) {
  if (!Array.isArray(values) || !values.length || !values.every(unit)) return null;
  const sum = values.reduce((a, b) => a + b, 0);
  if (!sum || Math.abs(sum - 1) > 1e-12) return null;
  const weights = values.map((w) => w === 0 ? 0 : w);
  if (Math.abs(sum - 1) > Number.EPSILON * 8) {
    const largest = weights.indexOf(Math.max(...weights));
    weights[largest] = 1 - weights.reduce((s, w, i) => s + (i === largest ? 0 : w), 0);
  }
  return weights.every(unit) ? weights : null;
}

export function vikorCriterionWeights(weights, index, value) {
  if (!Array.isArray(weights) || !weights.every(unit) || !unit(value)
    || !Number.isInteger(index) || index < 0 || index >= weights.length
    || Math.abs(weights.reduce((a, b) => a + b, 0) - 1) > 1e-12) return null;
  if (value === weights[index]) return canonicalVikorWeights(weights);
  const rest = weights.reduce((s, w, i) => s + (i === index ? 0 : w), 0);
  if (!rest) return value === 1 ? canonicalVikorWeights(weights) : null;
  return canonicalVikorWeights(weights.map((w, i) => i === index ? value : w / rest * (1 - value)));
}

// A grid point applies only at its recorded v and complete effective vector.
// There is no interpolation across weights or across strategy values.
export function readVikorGridPreview(lab, contract, input) {
  const grid = lab?.grid?.curves;
  if (!grid || !input || !Array.isArray(lab.alternativeIds)) return null;
  const official = canonicalVikorWeights(lab.weights);
  const curve = equalWeights(input.weights, official) ? grid.strategy
    : input.v === lab.v ? grid.criteria?.find((c) => {
      const index = lab.criterionIds.indexOf(c.criterionId);
      return index >= 0 && c.samples?.some((s) => equalWeights(s.weights, input.weights));
    }) : null;
  const sample = curve?.samples?.find((s) => equalWeights(s.weights, input.weights)
    && (curve === grid.strategy ? s.x === input.v : input.v === lab.v));
  const n = lab.alternativeIds.length;
  if (!sample || !Array.isArray(sample.scores) || sample.scores.length !== n || !sample.scores.every(unit)
    || !Array.isArray(sample.ranks) || sample.ranks.length !== n
    || !sample.ranks.every((r) => Number.isInteger(r) && r >= 1 && r <= n)) return null;
  const names = new Map(contract.lines.map((l) => [l.id, l.name]));
  if (!lab.alternativeIds.every((id) => names.has(id))) return null;
  const ranking = lab.alternativeIds.map((id, i) => ({ id, name: names.get(id),
    score: sample.scores[i], rank: sample.ranks[i] })).sort((a, b) => a.rank - b.rank);
  if (ranking.some((r, i) => i > 0 && r.score > ranking[i - 1].score + 1e-12)) return null;
  return { v: input.v, weights: input.weights, ranking };
}
