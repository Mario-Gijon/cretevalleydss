// Only a versioned exact-score contract establishes numeric tie groups.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function fraction(s) {
  if (typeof s !== "string" || !/^\d+\/[1-9]\d*$/.test(s) || s.length > 1024) return null;
  try { const [n, d] = s.split("/").map(BigInt); return n <= d ? { n, d } : null; } catch { return null; }
}
const compare = (a, b) => a.n * b.d < b.n * a.d ? -1 : a.n * b.d > b.n * a.d ? 1 : 0;

export function selectNumericDecoration(execution, ranking, model) {
  const raw = execution?.rawOutput, e = raw?.[model + "Ranking"], ids = e?.alternativeIds;
  const order = raw?.collective_ranking, scores = raw?.collective_scores, ranks = e?.ranks;
  if (e?.version !== 1 || !Array.isArray(ranking) || !Array.isArray(ids) || !ids.length || ids.length !== ranking.length
    || ids.some((id) => typeof id !== "string" || !id) || new Set(ids).size !== ids.length
    || !Array.isArray(order) || order.length !== ids.length || new Set(order).size !== ids.length
    || order.some((i) => !Number.isInteger(i) || i < 0 || i >= ids.length)
    || !Array.isArray(scores) || scores.length !== ids.length || (model === "edas" && !same(raw.a_s, scores))
    || !Array.isArray(e.exactScores) || e.exactScores.length !== ids.length || !Array.isArray(ranks) || ranks.length !== ids.length
    || !Array.isArray(e.criterionIds) || !e.criterionIds.length || new Set(e.criterionIds).size !== e.criterionIds.length
    || !Array.isArray(e.weights) || e.weights.length !== e.criterionIds.length || e.weights.some((w) => !Number.isFinite(w) || w < 0 || w > 1)
    || !e.weights.some((w) => w > 0) || !Array.isArray(e.directions) || e.directions.length !== e.criterionIds.length
    || e.directions.some((d) => !["min", "max"].includes(d))
    || !Array.isArray(raw.collective_matrix) || raw.collective_matrix.length !== ids.length
    || raw.collective_matrix.some((r) => !Array.isArray(r) || r.length !== e.criterionIds.length || r.some((v) => !Number.isFinite(v)))) return null;
  const exact = e.exactScores.map(fraction), expected = Array(ids.length);
  if (exact.some((v) => !v)) return null;
  for (let p = 0; p < order.length; p++) {
    const i = order[p], previous = order[p - 1], row = ranking[p], score = scores[i];
    if (p && compare(exact[previous], exact[i]) < 0) return null;
    expected[i] = p && compare(exact[previous], exact[i]) === 0 ? expected[previous] : p + 1;
    const approx = Number(exact[i].n * 100000000000000000n / exact[i].d) / 1e17;
    if (!Number.isFinite(score) || score < 0 || score > 1 || Math.abs(score - approx) > 2e-15
      || row?.id !== ids[i] || row.score !== score || row.position !== expected[i]) return null;
  }
  if (!same(ranks, expected)) return null;
  const leaders = order.filter((i) => ranks[i] === 1), last = order.filter((i) => ranks[i] === ranks[order.at(-1)]);
  const status = leaders.length === ids.length ? "no-discrimination" : leaders.length > 1 ? "shared-lead" : "ranked";
  const li = status === "no-discrimination" ? [] : leaders, ti = status === "no-discrimination" ? [] : last;
  if (e.status !== status || !same(e.leaderIndices, li) || !same(e.lastIndices, ti)
    || !same(e.leaderIds, li.map((i) => ids[i])) || !same(e.lastIds, ti.map((i) => ids[i]))) return null;
  return ranking.map((r) => r.position);
}
