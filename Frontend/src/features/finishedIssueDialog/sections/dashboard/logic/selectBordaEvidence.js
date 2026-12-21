// Borda's native ordinal rows only establish unique ranks when both criterion
// positions and total points are unambiguous. Never infer ties from display.
function selectBordaV2(execution, ranking) {
  const raw = execution?.rawOutput, e = raw?.bordaRanking;
  const ids = e?.alternativeIds, ranks = e?.ranks, scores = e?.scores, order = e?.order;
  const matrix = raw?.collective_matrix, criteria = e?.criterionIds, dirs = e?.directions;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (e?.version !== 2 || !Array.isArray(ranking) || !Array.isArray(ids) || ids.length !== ranking.length
    || ids.length < 1 || new Set(ids).size !== ids.length || ids.some((id) => typeof id !== "string" || !id)
    || !Array.isArray(criteria) || !criteria.length || new Set(criteria).size !== criteria.length
    || !Array.isArray(dirs) || dirs.length !== criteria.length || dirs.some((d) => !["min", "max"].includes(d))
    || !Array.isArray(matrix) || matrix.length !== ids.length || matrix.some((r) => !Array.isArray(r)
      || r.length !== criteria.length || r.some((v) => !Number.isFinite(v)))) return null;
  let cols = criteria.map((_, j) => j).filter((j) => matrix.some((r) => r[j] !== matrix[0][j]));
  if (!cols.length) cols = criteria.map((_, j) => j);
  const doubled = matrix.map((row) => cols.map((j) => {
    const better = matrix.filter((r) => dirs[j] === "max" ? r[j] > row[j] : r[j] < row[j]).length;
    const equal = matrix.filter((r) => r[j] === row[j]).length;
    return 2 * (ids.length - better) - (equal - 1);
  }));
  const totals = doubled.map((row) => row.reduce((a, b) => a + b, 0));
  const expectedRanks = totals.map((x) => 1 + totals.filter((y) => y > x).length);
  const expectedScores = totals.map((x) => x / 2);
  const status = new Set(totals).size === 1 ? "no-discrimination" : new Set(totals).size < ids.length ? "shared-points" : "ranked";
  if (e.status !== status || !same(e.retainedCriterionIds, cols.map((j) => criteria[j]))
    || !same(raw.matrix_used, matrix.map((r) => cols.map((j) => r[j])))
    || !same(e.pointsDoubled, doubled) || !same(e.points, doubled.map((r) => r.map((v) => v / 2)))
    || !same(scores, expectedScores) || !same(scores, raw.collective_scores) || !same(ranks, expectedRanks)
    || !same(order, raw.collective_ranking) || !Array.isArray(order) || order.length !== ids.length
    || new Set(order).size !== ids.length || order.some((i) => !Number.isInteger(i) || i < 0 || i >= ids.length)
    || order.some((i, p) => (p && scores[i] > scores[order[p - 1]])
      || ranking[p]?.id !== ids[i] || ranking[p]?.score !== scores[i] || ranking[p]?.position !== ranks[i])) return null;
  return ranking.map((r) => r.position);
}

export function selectBordaDecoration(execution, ranking) {
  if (execution?.rawOutput?.bordaRanking?.version === 2) return selectBordaV2(execution, ranking);
  const evidence = execution?.rawOutput?.bordaRanking;
  const raw = execution?.rawOutput;
  const { alternativeIds: ids, criterionIds, retainedCriterionIds, directions, points, scores, order } = evidence ?? {};
  if (evidence?.version !== 1 || evidence.status !== "strict" || !Array.isArray(ranking) || ranking.length < 2
    || !Array.isArray(ids) || ids.length !== ranking.length || new Set(ids).size !== ids.length
    || ids.some((id) => typeof id !== "string" || !id)
    || !Array.isArray(criterionIds) || !criterionIds.length || new Set(criterionIds).size !== criterionIds.length
    || !Array.isArray(retainedCriterionIds) || !retainedCriterionIds.length
    || new Set(retainedCriterionIds).size !== retainedCriterionIds.length
    || retainedCriterionIds.some((id) => !criterionIds.includes(id))
    || !Array.isArray(directions) || directions.length !== criterionIds.length || directions.some((d) => !["min", "max"].includes(d))
    || !Array.isArray(points) || points.length !== ids.length
    || points.some((row) => !Array.isArray(row) || row.length !== retainedCriterionIds.length
      || row.some((p) => !Number.isInteger(p) || p < 1 || p > ids.length))
    || !Array.isArray(scores) || scores.length !== ids.length || new Set(scores).size !== ids.length
    || !Array.isArray(order) || order.length !== ids.length || new Set(order).size !== ids.length
    || order.some((i) => !Number.isInteger(i) || i < 0 || i >= ids.length)
    || !Array.isArray(raw?.collective_scores) || raw.collective_scores.length !== ids.length
    || !Array.isArray(raw?.collective_ranking) || raw.collective_ranking.length !== ids.length
    || scores.some((s, i) => s !== raw.collective_scores[i] || s !== points[i].reduce((a, b) => a + b, 0))
    || order.some((i, p) => i !== raw.collective_ranking[p] || (p > 0 && scores[i] >= scores[order[p - 1]]))
    || retainedCriterionIds.some((_, j) => new Set(points.map((row) => row[j])).size !== ids.length)) return null;
  if (ranking.some((row, p) => row.id !== ids[order[p]] || row.score !== scores[order[p]] || row.position !== p + 1)) return null;
  return ranking.map((row) => row.position);
}
