import { validSensitivityEntry, previewCriterionWeights } from "../resultsAnalysis/logic/sensitivityWeights.js";
import { makeRankingDecoration } from "../dashboard/logic/selectRankingDecoration.js";

export const sameLabBase = (a, b) => !!a && !!b
  && ["version", "stageResultId", "executionAttemptId", "modelId", "snapshotHash"].every((key) => a[key] === b[key]);

// The server canonicalizes the official vector before hashing it. Legacy
// official weights can have a sum different from one.
function canonicalBase(weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return null;
  const scale = Math.abs(sum - 1) > 1e-12 ? sum : 1;
  const result = weights.map((w) => w / scale);
  const max = Math.max(...result);
  const largest = result.findIndex((w) => max - w <= Number.EPSILON * 4);
  result[largest] = 1 - result.reduce((sum, w, i) => sum + (i === largest ? 0 : w), 0);
  return result;
}

export function readTopsisCurve(data, contract, index) {
  if (data?.version !== 1 || !sameLabBase(data.base, contract.token) || data.criterionId !== contract.criterionIds[index]
    || !Array.isArray(data.samples) || data.samples.length !== 101 || !Array.isArray(data.entries)) return null;
  if (data.entries.length > 101) return null;
  const entries = new Map(data.entries.map((entry) => [entry?.hash, entry]));
  if (entries.size !== data.entries.length) return null;
  const grid = new Map();
  const normalized = canonicalBase(contract.base.weights);
  if (!normalized) return null;
  for (let i = 0; i <= 100; i++) {
    const sample = data.samples[i];
    if (sample?.weight !== i / 100) return null;
    if (sample.status === "unavailable") continue;
    const entry = entries.get(sample.hash);
    const official = sample.weight === contract.base.weights[index] || sample.weight === normalized[index];
    const expected = official ? normalized : previewCriterionWeights(contract.base.weights, index, sample.weight);
    if (!validSensitivityEntry(entry, contract.count) || !expected
      || entry.weights.some((w, j) => Math.abs(w - expected[j]) > 1e-10)) return null;
    grid.set(sample.weight, entry);
  }
  grid.source = data.source;
  return grid;
}

export function trustedTopsisDecoration(ranking) {
  if (!Array.isArray(ranking) || ranking.length < 2) return null;
  let groupScore;
  for (let i = 0; i < ranking.length; i++) {
    const score = ranking[i].score;
    if (!Number.isFinite(score) || score < 0 || score > 1 || (i && score > ranking[i - 1].score)) return null;
    const same = i > 0 && Math.abs(score - groupScore) <= Math.max(1e-15, 1e-12 * Math.max(Math.abs(score), Math.abs(groupScore)));
    if (ranking[i].position !== (same ? ranking[i - 1].position : i + 1)) return null;
    if (!same) groupScore = score;
  }
  return makeRankingDecoration(ranking, ranking.map((r) => r.position));
}
