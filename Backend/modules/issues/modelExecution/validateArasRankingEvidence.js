// Validate the versioned native result before accepting shared ranks or using it for sensitivity.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ratio = (value, signed = false) => {
  if (typeof value !== "string" || value.length > 2048 || !(signed ? /^-?\d+\/[1-9]\d*$/ : /^\d+\/[1-9]\d*$/).test(value)) return null;
  try { const [n, d] = value.split("/").map(BigInt); return { n, d }; } catch { return null; }
};
const compare = (a, b) => a.n * b.d < b.n * a.d ? -1 : a.n * b.d > b.n * a.d ? 1 : 0;
const vector = (v, n, test = Number.isFinite) => Array.isArray(v) && v.length === n && v.every(test);
const matrix = (v, n, m, test = Number.isFinite) => Array.isArray(v) && v.length === n && v.every((r) => vector(r, m, test));
const ids = (v) => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "string" && x.length > 0) && new Set(v).size === v.length;
const approx = (r) => Number(r.n * 100000000000000000n / r.d) / 1e17;

export function isValidArasRankingEvidence(result) {
  const raw = result?.rawOutput, e = raw?.arasRanking, u = raw?.arasUtilities, rows = result?.rankedAlternatives;
  if (e?.version !== 1 || !ids(e.alternativeIds) || !ids(e.criterionIds)) return false;
  const n = e.alternativeIds.length, m = e.criterionIds.length;
  if (!vector(e.weights, m, (v) => Number.isFinite(v) && v >= 0 && v <= 1) || !e.weights.some((v) => v > 0)
    || !vector(e.directions, m, (v) => ["min", "max"].includes(v))
    || !matrix(e.exactMatrix, n, m, (v) => Boolean(ratio(v, true))) || !matrix(raw.collective_matrix, n, m)
    || !vector(e.exactScores, n, (v) => { const r = ratio(v); return r && r.n <= r.d; })
    || !vector(raw.collective_scores, n, (v) => Number.isFinite(v) && v >= 0 && v <= 1)
    || !vector(e.ranks, n, (v) => Number.isInteger(v) && v >= 1 && v <= n)
    || !vector(raw.collective_ranking, n, (v) => Number.isInteger(v) && v >= 0 && v < n)
    || new Set(raw.collective_ranking).size !== n || !Array.isArray(rows) || rows.length !== n
    || !u || typeof u.scaleDefined !== "boolean" || !vector(u.ideal, m)
    || !vector(u.criterionStates, m, (v) => ["active", "constant", "inactive"].includes(v))
    || u.criterionStates.some((v, j) => (v === "inactive") !== (e.weights[j] === 0))
    || !Array.isArray(u.retainedIndices) || !u.retainedIndices.length
    || new Set(u.retainedIndices).size !== u.retainedIndices.length
    || u.retainedIndices.some((j) => !Number.isInteger(j) || j < 0 || j >= m || !e.weights[j])) return false;
  const active = e.criterionIds.map((_, j) => j).filter((j) => u.criterionStates[j] === "active");
  const retained = active.length ? active : e.criterionIds.map((_, j) => j).filter((j) => e.weights[j] > 0);
  if (!same(retained, u.retainedIndices)) return false;
  // Check states against exact values so display rounding cannot hide variation.
  for (let j = 0; j < m; j++) {
    const first = ratio(e.exactMatrix[0][j], true);
    const varying = e.exactMatrix.some((row) => compare(first, ratio(row[j], true)) !== 0);
    const expected = !e.weights[j] ? "inactive" : varying ? "active" : "constant";
    if (u.criterionStates[j] !== expected) return false;
  }
  const k = retained.length;
  let totals, ideal;
  if (u.scaleDefined) {
    if (!matrix(u.normalizedMatrix, n, k) || !matrix(u.weightedMatrix, n, k)
      || !vector(u.idealNormalized, k) || !vector(u.idealWeighted, k) || !vector(u.totals, n)
      || !Number.isFinite(u.idealTotal) || u.idealTotal <= 0 || !vector(u.exactTotals, n, (v) => Boolean(ratio(v)))
      || !(ideal = ratio(u.exactIdealTotal)) || ideal.n <= 0n) return false;
    const close = (a, b) => Math.abs(a - b) <= 2e-14 * Math.max(1, Math.abs(a), Math.abs(b));
    const sum = (row) => row.reduce((a, b) => a + b, 0);
    if (u.normalizedMatrix.some((row) => row.some((v) => v < 0 || v > 1))
      || u.idealNormalized.some((v) => v < 0 || v > 1)
      || u.weightedMatrix.some((row, i) => row.some((v, k) => !close(v, u.normalizedMatrix[i][k] * e.weights[retained[k]])))
      || u.idealWeighted.some((v, k) => !close(v, u.idealNormalized[k] * e.weights[retained[k]]))
      || u.totals.some((v, i) => !close(v, sum(u.weightedMatrix[i])))
      || !close(u.idealTotal, sum(u.idealWeighted)) || !close(u.idealTotal, approx(ideal))) return false;
    totals = u.exactTotals.map((v) => ratio(v));
    if (totals.some((v, i) => !close(u.totals[i], approx(v)))) return false;
  } else if (active.length || ["normalizedMatrix", "weightedMatrix", "idealNormalized", "idealWeighted",
    "totals", "idealTotal", "exactTotals", "exactIdealTotal"].some((key) => u[key] !== null)) return false;
  const exact = e.exactScores.map((v) => ratio(v)), ranks = Array(n), order = raw.collective_ranking;
  for (let p = 0; p < n; p++) {
    const i = order[p], prev = order[p - 1], row = rows[p], score = raw.collective_scores[i];
    if (p && compare(exact[prev], exact[i]) < 0) return false;
    ranks[i] = p && compare(exact[prev], exact[i]) === 0 ? ranks[prev] : p + 1;
    if (Math.abs(score - approx(exact[i])) > 2e-15 || !row || row.alternativeId !== e.alternativeIds[i]
      || row.rank !== ranks[i] || row.score !== score) return false;
    if (u.scaleDefined) {
      if (compare(exact[i], { n: totals[i].n * ideal.d, d: totals[i].d * ideal.n }) !== 0) return false;
    } else if (exact[i].n !== exact[i].d) return false;
  }
  if (!same(e.ranks, ranks)) return false;
  const leaders = order.filter((i) => ranks[i] === 1), last = order.filter((i) => ranks[i] === ranks[order.at(-1)]);
  const status = leaders.length === n ? "no-discrimination" : leaders.length > 1 ? "shared-lead" : "ranked";
  const li = status === "no-discrimination" ? [] : leaders, ti = status === "no-discrimination" ? [] : last;
  return e.status === status && same(e.leaderIndices, li) && same(e.lastIndices, ti)
    && same(e.leaderIds, li.map((i) => e.alternativeIds[i])) && same(e.lastIds, ti.map((i) => e.alternativeIds[i]));
}
