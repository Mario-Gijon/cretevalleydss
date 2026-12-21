// Only Borda v2 permits shared competition ranks under its positional rule.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function isValidBordaRankingEvidence(result) {
  const raw = result?.rawOutput, e = raw?.bordaRanking, rows = result?.rankedAlternatives;
  const ids = e?.alternativeIds, criteria = e?.criterionIds, dirs = e?.directions;
  const matrix = raw?.collective_matrix, retained = e?.retainedCriterionIds;
  if (e?.version !== 2 || !Array.isArray(ids) || ids.length < 1 || ids.some((id) => typeof id !== "string" || !id)
    || new Set(ids).size !== ids.length || !Array.isArray(criteria) || !criteria.length
    || criteria.some((id) => typeof id !== "string" || !id) || new Set(criteria).size !== criteria.length
    || !Array.isArray(dirs) || dirs.length !== criteria.length || dirs.some((d) => !["min", "max"].includes(d))
    || !Array.isArray(matrix) || matrix.length !== ids.length || matrix.some((r) => !Array.isArray(r)
      || r.length !== criteria.length || r.some((v) => !Number.isFinite(v)))
    || !Array.isArray(rows) || rows.length !== ids.length) return false;
  let columns = criteria.map((_, j) => j).filter((j) => matrix.some((r) => r[j] !== matrix[0][j]));
  if (!columns.length) columns = criteria.map((_, j) => j);
  if (!same(retained, columns.map((j) => criteria[j])) || !same(raw.matrix_used, matrix.map((r) => columns.map((j) => r[j])))) return false;
  const doubled = matrix.map((row) => columns.map((j) => {
    const better = matrix.filter((r) => dirs[j] === "max" ? r[j] > row[j] : r[j] < row[j]).length;
    const equal = matrix.filter((r) => r[j] === row[j]).length;
    return 2 * (ids.length - better) - (equal - 1);
  }));
  const totals = doubled.map((row) => row.reduce((a, b) => a + b, 0));
  const scores = totals.map((x) => x / 2);
  const ranks = totals.map((x) => 1 + totals.filter((y) => y > x).length);
  const order = e.order;
  const status = new Set(totals).size === 1 ? "no-discrimination" : new Set(totals).size < ids.length ? "shared-points" : "ranked";
  if (e.status !== status || !same(e.pointsDoubled, doubled) || !same(e.points, doubled.map((r) => r.map((v) => v / 2)))
    || !same(e.scores, scores) || !same(raw.collective_scores, scores) || !same(e.ranks, ranks)
    || !same(order, raw.collective_ranking) || !Array.isArray(order) || order.length !== ids.length
    || new Set(order).size !== ids.length || order.some((i) => !Number.isInteger(i) || i < 0 || i >= ids.length)) return false;
  return order.every((i, p) => rows[p]?.alternativeId === ids[i] && rows[p].score === scores[i]
    && rows[p].rank === ranks[i] && (!p || scores[order[p - 1]] >= scores[i]));
}
