const finite = (value) => typeof value === "number" && Number.isFinite(value);
const validWeight = (value) => finite(value) && value >= 0 && value <= 1;
const uniqueIds = (ids) => Array.isArray(ids) && ids.length > 0
  && ids.every((id) => typeof id === "string" && id.length > 0) && new Set(ids).size === ids.length;

export function validSensitivityEntry(entry, count) {
  return typeof entry?.hash === "string"
    && Array.isArray(entry.weights) && entry.weights.length === count.criteria && entry.weights.every(validWeight)
    && Array.isArray(entry.scores) && entry.scores.length === count.alternatives && entry.scores.every(validWeight)
    && Array.isArray(entry.ranks) && entry.ranks.length === count.alternatives
    && entry.ranks.every((rank) => Number.isInteger(rank) && rank >= 1 && rank <= count.alternatives)
    && Array.isArray(entry.ranking) && entry.ranking.length === count.alternatives
    && new Set(entry.ranking).size === count.alternatives
    && entry.ranking.every((index) => Number.isInteger(index) && index >= 0 && index < count.alternatives)
    && typeof entry.discriminates === "boolean";
}

export function readSensitivityContract(data, context) {
  if (data?.version !== 1 || data.canRun !== true || data.base?.version !== 1
    || !["stageResultId", "executionAttemptId", "modelId", "snapshotHash"].every((key) => typeof data.base[key] === "string" && data.base[key])
    || !uniqueIds(data.criterionIds) || !uniqueIds(data.alternativeIds) || data.alternativeIds.length < 2
    || !Array.isArray(data.entries)) return null;
  const count = { criteria: data.criterionIds.length, alternatives: data.alternativeIds.length };
  const base = data.entries.find((entry) => entry?.hash === data.baseHash);
  if (!validSensitivityEntry(base, count)) return null;
  const names = (ids, records, kind) => ids.map((id, index) =>
    records?.find((record) => record.id === id)?.name || `${kind} ${index + 1}`);
  return {
    token: data.base, count, base, criterionIds: data.criterionIds, alternativeIds: data.alternativeIds,
    colorIds: [...new Set([...(context?.alternatives || []).map((entry) => entry.id), ...data.alternativeIds])],
    criteria: names(data.criterionIds, context?.criteria, "Criterion"),
    alternatives: names(data.alternativeIds, context?.alternatives, "Alternative"),
    sampled: data.showLab === true && ["ready", "partial"].includes(data.status)
      ? data.entries.filter((entry) => validSensitivityEntry(entry, count)) : [],
  };
}

// Only redistribute weights for the preview. Scores and ranks always come from H2.
export function previewCriterionWeights(baseWeights, index, value) {
  if (!Array.isArray(baseWeights) || !baseWeights.every(validWeight) || !validWeight(value)
    || index < 0 || index >= baseWeights.length) return null;
  if (baseWeights[index] === value) return [...baseWeights];
  const sum = baseWeights.reduce((a, b) => a + b, 0);
  if (!sum) return null;
  const normalized = baseWeights.map((weight) => Math.abs(sum - 1) > 1e-12 ? weight / sum : weight);
  const max = Math.max(...normalized);
  const largest = normalized.findIndex((weight) => max - weight <= Number.EPSILON * 4);
  normalized[largest] = 1 - normalized.reduce((total, weight, i) => total + (i === largest ? 0 : weight), 0);
  const other = normalized.reduce((total, weight, i) => total + (i === index ? 0 : weight), 0);
  if (value < 1 && other === 0) return null;
  return normalized.map((weight, i) => i === index ? value : value === 1 ? 0 : weight / other * (1 - value));
}

export function criterionSamples(contract, index) {
  return contract.sampled.filter((entry) => {
    const preview = previewCriterionWeights(contract.base.weights, index, entry.weights[index]);
    return preview && preview.every((weight, i) => Math.abs(weight - entry.weights[i]) <= 1e-10);
  }).sort((a, b) => a.weights[index] - b.weights[index]);
}
