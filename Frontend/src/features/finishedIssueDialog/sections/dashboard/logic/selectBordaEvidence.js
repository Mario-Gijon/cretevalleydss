// Borda's native ordinal rows only establish unique ranks when both criterion
// positions and total points are unambiguous. Never infer ties from display.
export function selectBordaDecoration(execution, ranking) {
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
