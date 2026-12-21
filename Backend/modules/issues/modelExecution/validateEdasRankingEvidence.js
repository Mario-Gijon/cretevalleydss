// The EDAS native contract groups exact rational scores, before JSON rounding.
const rational = (value) => {
  if (typeof value !== "string" || !/^\d+\/[1-9]\d*$/.test(value)) return null;
  try {
    const [n, d] = value.split("/").map(BigInt);
    return n <= d ? { n, d } : null;
  } catch { return null; }
};
const compare = (a, b) => a.n * b.d < b.n * a.d ? -1 : a.n * b.d > b.n * a.d ? 1 : 0;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function isValidEdasRankingEvidence(result) {
  const raw = result?.rawOutput, e = raw?.edasRanking, rows = result?.rankedAlternatives;
  const ids = e?.alternativeIds, criteria = e?.criterionIds, weights = e?.weights, directions = e?.directions;
  if (e?.version !== 1 || !Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== "string" || !id)
    || new Set(ids).size !== ids.length || !Array.isArray(criteria) || !criteria.length
    || criteria.some((id) => typeof id !== "string" || !id) || new Set(criteria).size !== criteria.length
    || !Array.isArray(weights) || weights.length !== criteria.length || weights.some((w) => !Number.isFinite(w) || w < 0 || w > 1)
    || !weights.some((w) => w > 0) || !Array.isArray(directions) || directions.length !== criteria.length
    || directions.some((d) => !["min", "max"].includes(d)) || !Array.isArray(e.exactScores)
    || e.exactScores.length !== ids.length || !Array.isArray(rows) || rows.length !== ids.length
    || !Array.isArray(raw.collective_matrix) || raw.collective_matrix.length !== ids.length
    || raw.collective_matrix.some((r) => !Array.isArray(r) || r.length !== criteria.length || r.some((v) => !Number.isFinite(v)))) return false;
  const signedRatio = (v) => typeof v === "string" && v.length <= 2048 && /^-?\d+\/[1-9]\d*$/.test(v);
  const vector = (v, size) => Array.isArray(v) && v.length === size && v.every(Number.isFinite);
  const matrix = (v) => Array.isArray(v) && v.length === ids.length && v.every((row) => vector(row, criteria.length));
  const d = raw.edasDistances;
  if (!Array.isArray(e.exactMatrix) || e.exactMatrix.length !== ids.length
    || e.exactMatrix.some((row) => !Array.isArray(row) || row.length !== criteria.length || !row.every(signedRatio))
    || !d || !vector(d.averages, criteria.length) || !matrix(d.pda) || !matrix(d.nda)
    || !vector(d.sp, ids.length) || !vector(d.sn, ids.length)
    || !Array.isArray(d.exactSp) || d.exactSp.length !== ids.length || !d.exactSp.every(signedRatio)
    || !Array.isArray(d.exactSn) || d.exactSn.length !== ids.length || !d.exactSn.every(signedRatio)
    || !Array.isArray(d.criterionStates) || d.criterionStates.length !== criteria.length
    || d.criterionStates.some((state, j) => !["active", "constant", "inactive"].includes(state)
      || (state === "inactive") !== (weights[j] === 0))
    || !([d.nsp, d.nsn].every((v) => v === null) && e.status === "no-discrimination"
      || [d.nsp, d.nsn].every((v) => vector(v, ids.length)))) return false;
  const exact = e.exactScores.map(rational), order = raw.collective_ranking, scores = raw.collective_scores;
  if (exact.some((v) => !v) || !Array.isArray(order) || order.length !== ids.length || new Set(order).size !== ids.length
    || order.some((i) => !Number.isInteger(i) || i < 0 || i >= ids.length)
    || !Array.isArray(scores) || scores.length !== ids.length || !same(raw.a_s, scores)
    || !Array.isArray(e.ranks) || e.ranks.length !== ids.length) return false;
  const ranks = Array(ids.length);
  for (let p = 0; p < order.length; p++) {
    const i = order[p], previous = order[p - 1];
    if (p && compare(exact[previous], exact[i]) < 0) return false;
    ranks[i] = p && compare(exact[previous], exact[i]) === 0 ? ranks[previous] : p + 1;
  }
  if (!same(e.ranks, ranks)) return false;
  for (let i = 0; i < ids.length; i++) {
    // Decimal conversion is bounded even when the fraction's terms exceed Number.
    const approx = Number(exact[i].n * 100000000000000000n / exact[i].d) / 1e17;
    if (!Number.isFinite(scores[i]) || scores[i] < 0 || scores[i] > 1 || Math.abs(scores[i] - approx) > 2e-15) return false;
  }
  for (let p = 0; p < order.length; p++) {
    const i = order[p], row = rows[p];
    if (!row || row.alternativeId !== ids[i] || row.rank !== ranks[i] || row.score !== scores[i]
      || (p && compare(exact[order[p - 1]], exact[i]) < 0)) return false;
  }
  const leaders = order.filter((i) => ranks[i] === 1), last = order.filter((i) => ranks[i] === ranks[order.at(-1)]);
  const status = leaders.length === ids.length ? "no-discrimination" : leaders.length > 1 ? "shared-lead" : "ranked";
  const li = status === "no-discrimination" ? [] : leaders, ti = status === "no-discrimination" ? [] : last;
  return e.status === status && same(e.leaderIndices, li) && same(e.lastIndices, ti)
    && same(e.leaderIds, li.map((i) => ids[i])) && same(e.lastIds, ti.map((i) => ids[i]));
}
