// Only the versioned evidence emitted by new VIKOR runs permits shared ranks.
export const isValidVikorRankingEvidence = (result) => {
  const raw = result?.rawOutput;
  const evidence = raw?.vikorRanking;
  const ranked = result?.rankedAlternatives;
  const ids = evidence?.alternativeIds;
  const ranks = evidence?.ranks;
  const order = raw?.collective_ranking;
  const scores = raw?.collective_scores;
  if (evidence?.version !== 1 || !Array.isArray(ids) || ids.length < 2
    || ids.some((id) => typeof id !== "string" || !id.trim()) || new Set(ids).size !== ids.length
    || !Array.isArray(ranks) || ranks.length !== ids.length || ranks.some((r) => !Number.isInteger(r) || r < 1)
    || !Array.isArray(order) || order.length !== ids.length || new Set(order).size !== ids.length
    || order.some((i) => !Number.isInteger(i) || i < 0 || i >= ids.length)
    || !Array.isArray(scores) || scores.length !== ids.length || scores.some((s) => !Number.isFinite(s) || s < -1e-12 || s > 1 + 1e-12)
    || !Array.isArray(ranked) || ranked.length !== ids.length) return false;
  const sameSet = (actual, expected) => Array.isArray(actual) && actual.length === expected.length
    && new Set(actual).size === actual.length && expected.every((id) => actual.includes(id));
  for (let p = 0; p < order.length; p++) {
    const i = order[p], entry = ranked[p], previous = p ? order[p - 1] : null;
    if (!entry || entry.alternativeId !== ids[i] || entry.rank !== ranks[i]
      || !Number.isFinite(entry.score) || Math.abs(entry.score - scores[i]) > 1e-12
      || (p && (ranks[i] < ranks[previous] || scores[i] > scores[previous] + 1e-12))
      || (p === 0 && ranks[i] !== 1)
      || (p && ranks[i] !== ranks[previous] && ranks[i] !== p + 1)
      || (p && ranks[i] === ranks[previous] && Math.abs(scores[i] - scores[previous]) > 1e-12)) return false;
  }
  const leaderIndices = order.filter((i) => ranks[i] === 1);
  const leaders = leaderIndices.map((i) => ids[i]);
  const lastRank = ranks[order.at(-1)];
  const lastIndices = order.filter((i) => ranks[i] === lastRank);
  const last = lastIndices.map((i) => ids[i]);
  if (leaders.length === ids.length) return evidence.status === "no-discrimination"
    && sameSet(evidence.leaderIds, []) && sameSet(evidence.lastIds, [])
    && sameSet(evidence.leaderIndices, []) && sameSet(evidence.lastIndices, []);
  return evidence.status === (leaders.length > 1 ? "shared-lead" : "ranked")
    && sameSet(evidence.leaderIds, leaders) && sameSet(evidence.lastIds, last)
    && sameSet(evidence.leaderIndices, leaderIndices) && sameSet(evidence.lastIndices, lastIndices);
};
