import { isValidArasRankingEvidence } from "./validateArasRankingEvidence.js";
import { div, mul, cmp, sum, encode, parseRatio, fromNumber, close } from "../shared/exactRational.js";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const floats = (actual, expected) => expected === null ? actual === null
  : Array.isArray(actual) && actual.length === expected.length && actual.every((v, i) => close(v, expected[i]));
const floatMatrix = (actual, expected) => expected === null ? actual === null
  : Array.isArray(actual) && actual.length === expected.length && actual.every((r, i) => floats(r, expected[i]));

// The general ranking validator checks the saved ranking. A signed weight save
// also requires the complete normalization and ideal calculation to agree.
export function isValidArasWeightEvidence(result) {
  try {
    if (!isValidArasRankingEvidence(result)) return false;
    const raw = result.rawOutput, e = raw.arasRanking, u = raw.arasUtilities;
    if (e.exactMatrix.some(row => row.some(v => v.length > 512))) return false;
    const x = e.exactMatrix.map(row => row.map(parseRatio)), w = e.weights;
    const keep = u.retainedIndices, active = u.criterionStates.includes("active");
    if (!floatMatrix(raw.collective_matrix, x)) return false;
    const ideal = w.map((_, j) => x.map(row => row[j]).reduce((a, b) =>
      cmp(a, b) * (e.directions[j] === "max" ? 1 : -1) >= 0 ? a : b));
    if (!floats(u.ideal, ideal)
      || !same(raw.matrix_used, raw.collective_matrix.map(row => keep.map(j => row[j])))
      || !same(raw.weights_used, keep.map(j => w[j]))) return false;
    const valid = keep.every(j => e.directions[j] === "min"
      ? x.every(row => row[j][0] > 0n)
      : x.every(row => row[j][0] >= 0n) && ideal[j][0] > 0n);
    if ((!valid && active) || u.scaleDefined !== valid) return false;
    if (valid) {
      const transform = (v, j) => e.directions[j] === "max" ? v : div([1n, 1n], v);
      const ref = keep.map(j => transform(ideal[j], j));
      const columns = keep.map((j, k) => sum([ref[k], ...x.map(row => transform(row[j], j))]));
      const normalized = x.map(row => keep.map((j, k) => div(transform(row[j], j), columns[k])));
      const idealNormalized = ref.map((v, k) => div(v, columns[k]));
      // Weight decimals are the exact values received by the native model.
      const weights = w.map(fromNumber);
      const weighted = normalized.map(row => row.map((v, k) => mul(v, weights[keep[k]])));
      const idealWeighted = idealNormalized.map((v, k) => mul(v, weights[keep[k]]));
      const totals = weighted.map(sum), idealTotal = sum(idealWeighted);
      if (idealTotal[0] <= 0n || !floatMatrix(u.normalizedMatrix, normalized)
        || !floatMatrix(u.weightedMatrix, weighted) || !floats(u.idealNormalized, idealNormalized)
        || !floats(u.idealWeighted, idealWeighted) || !floats(u.totals, totals)
        || !close(u.idealTotal, idealTotal) || !same(u.exactTotals, totals.map(encode))
        || u.exactIdealTotal !== encode(idealTotal)
        || !same(e.exactScores, totals.map(v => encode(div(v, idealTotal))))) return false;
    }
    const order = raw.collective_ranking;
    const scores = e.exactScores.map(parseRatio);
    const canonicalOrder = Array.from({ length: scores.length }, (_, i) => i).sort((a, b) =>
      -cmp(scores[a], scores[b]) || (e.alternativeIds[a] < e.alternativeIds[b] ? -1 : 1));
    if (!same(order, canonicalOrder) || !floats(raw.collective_scores, scores)) return false;
    const leaders = e.status === "no-discrimination" ? [] : order.filter(i => e.ranks[i] === 1);
    const last = e.status === "no-discrimination" ? [] : order.filter(i => e.ranks[i] === e.ranks[order.at(-1)]);
    return same(e.leaderIds, leaders.map(i => e.alternativeIds[i]))
      && same(e.lastIds, last.map(i => e.alternativeIds[i]))
      && result.rankedAlternatives.every(row => typeof row.name === "string" && row.name.length > 0);
  } catch { return false; }
}
