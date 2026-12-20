// The versioned marker is emitted only by new VIKOR executions.
export function selectVikorFinalRanking(execution, ranking) {
  const modelKey = execution?.requestSnapshot?.apiModelKey ?? execution?.modelSpecificOutput?.apiModelKey
    ?? execution?.model?.technical?.apiModelKey;
  const evidence = execution?.rawOutput?.vikorRanking;
  if (modelKey !== "vikor" || evidence == null) return null;
  const ids = evidence.alternativeIds, ranks = evidence.ranks;
  const invalid = { status: "invalid" };
  if (evidence.version !== 1 || !Array.isArray(ids) || !Array.isArray(ranks)
    || ids.length !== ranking.length || ranks.length !== ids.length || new Set(ids).size !== ids.length
    || ids.some((id) => typeof id !== "string" || !id)
    || ranks.some((rank) => !Number.isInteger(rank) || rank < 1)
    || ranking.some((row) => !ids.includes(row.id) || ranks[ids.indexOf(row.id)] !== row.position)
    || new Set(ranking.map((row) => row.id)).size !== ids.length) return invalid;
  for (let i = 0; i < ranking.length; i++) {
    const row = ranking[i], previous = ranking[i - 1];
    if (!Number.isFinite(row.score) || row.score < -1e-12 || row.score > 1 + 1e-12
      || (i === 0 && row.position !== 1)
      || (previous && (row.score > previous.score + 1e-12 || row.position < previous.position
        || (row.position !== previous.position && row.position !== i + 1)
        || (row.position === previous.position && Math.abs(row.score - previous.score) > 1e-12)))) return invalid;
  }
  const leaders = ranking.filter((row) => row.position === 1).map((row) => row.id);
  const lastRank = Math.max(...ranks);
  const last = ranking.filter((row) => row.position === lastRank).map((row) => row.id);
  const same = (a, b) => Array.isArray(a) && a.length === b.length && new Set(a).size === a.length && b.every((id) => a.includes(id));
  if (leaders.length === ids.length) {
    return evidence.status === "no-discrimination" && same(evidence.leaderIds, []) && same(evidence.lastIds, [])
      ? { status: evidence.status, leaderIds: [], lastIds: [] } : invalid;
  }
  const status = leaders.length > 1 ? "shared-lead" : "ranked";
  return evidence.status === status && same(evidence.leaderIds, leaders) && same(evidence.lastIds, last)
    ? { status, leaderIds: leaders, lastIds: last } : invalid;
}
