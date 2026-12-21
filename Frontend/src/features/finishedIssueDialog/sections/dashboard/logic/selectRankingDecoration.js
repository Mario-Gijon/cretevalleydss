import { selectPrometheeViDecoration } from "./selectPrometheeViEvidence.js";
import { selectWaspasDecoration } from "./selectWaspasEvidence.js";
import { selectMarcosDecoration } from "./selectMarcosEvidence.js";
import { selectArasDecoration } from "./selectArasEvidence.js";
import { selectEdasDecoration } from "./selectEdasEvidence.js";
import { selectBordaDecoration } from "./selectBordaEvidence.js";
import { selectVikorFinalRanking } from "./selectVikorFinalRanking.js";

// The caller supplies authoritative competition ranks in display order.
// This function only validates and decorates those groups.
export function makeRankingDecoration(ranking, officialRanks) {
  if (!Array.isArray(ranking) || ranking.length < 2 || !Array.isArray(officialRanks)
    || officialRanks.length !== ranking.length || new Set(ranking.map((r) => r?.id)).size !== ranking.length
    || ranking.some((r, i) => typeof r?.id !== "string" || !r.id || !Number.isInteger(officialRanks[i])
      || r.position !== officialRanks[i] || officialRanks[i] < 1
      || (i === 0 ? officialRanks[i] !== 1 : officialRanks[i] !== officialRanks[i - 1] && officialRanks[i] !== i + 1))) return null;
  const last = officialRanks.at(-1);
  const allTied = last === 1;
  return { allTied, leaderIds: allTied ? [] : ranking.filter((_, i) => officialRanks[i] === 1).map((r) => r.id),
    lastIds: allTied ? [] : ranking.filter((_, i) => officialRanks[i] === last).map((r) => r.id) };
}

const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);
const closeTopsis = (a, b) => Math.abs(a - b) <= Math.max(1e-15, 1e-12 * Math.max(Math.abs(a), Math.abs(b)));

// Numeric v2 TOPSIS emits competition ranks. Its v1 adapter emits ordinal
// positions, including for ties. Without a version, only fully separated
// native scores can prove the same ranks under both contracts.
function topsisDecoration(payload, execution, ranking) {
  const version = execution?.requestSnapshot?.context?.issue?.inputContractVersion ?? payload?.issue?.inputContractVersion;
  if (version != null && version !== 2) return null;
  const raw = execution?.rawOutput, evidence = raw?.numericEvidence;
  const ids = evidence?.base?.alternativeIds, order = evidence?.ranking, ranks = evidence?.ranks, scores = evidence?.scores;
  if (evidence?.version !== 1 || typeof evidence.discriminates !== "boolean" || !Array.isArray(ids)
    || ids.length !== ranking.length || new Set(ids).size !== ids.length
    || ids.some((id) => typeof id !== "string" || !id) || !Array.isArray(order) || order.length !== ids.length
    || new Set(order).size !== ids.length || order.some((i) => !Number.isInteger(i) || i < 0 || i >= ids.length)
    || !Array.isArray(ranks) || ranks.length !== ids.length || !Array.isArray(scores) || scores.length !== ids.length
    || scores.some((s) => !Number.isFinite(s) || s < 0 || s > 1)
    || !same(order, raw.collective_ranking) || !same(ranks, raw.ranks) || !same(scores, raw.collective_scores)
    || evidence.discriminates !== raw.discriminates) return null;
  let groupScore;
  for (let p = 0; p < order.length; p++) {
    const i = order[p], row = ranking[p], score = scores[i];
    if (row.id !== ids[i] || !Number.isFinite(row.score) || row.score !== score
      || row.position !== ranks[i] || (p > 0 && score > scores[order[p - 1]])) return null;
    if (version !== 2 && (!evidence.discriminates || ranks[i] !== p + 1
      || (p > 0 && closeTopsis(score, scores[order[p - 1]])))) return null;
    const expected = p === 0 || !closeTopsis(score, groupScore) ? p + 1 : ranks[order[p - 1]];
    if (expected !== ranks[i]) return null;
    if (expected === p + 1) groupScore = score;
  }
  if (!evidence.discriminates && ranks.some((r) => r !== 1)) return null;
  return makeRankingDecoration(ranking, order.map((i) => ranks[i]));
}

export function selectRankingDecoration(payload, execution, ranking) {
  if (!Array.isArray(ranking)) return null;
  const key = execution?.requestSnapshot?.apiModelKey ?? execution?.modelSpecificOutput?.apiModelKey
    ?? execution?.model?.technical?.apiModelKey;
  if (key === "promethee_vi") {
    const ranks = selectPrometheeViDecoration(execution, ranking);
    return (ranks && makeRankingDecoration(ranking, ranks)) || { neutral: true, leaderIds: [], lastIds: [] };
  }
  if (key === "waspas") {
    const ranks = selectWaspasDecoration(execution, ranking);
    return (ranks && makeRankingDecoration(ranking, ranks)) || { neutral: true, leaderIds: [], lastIds: [] };
  }
  if (key === "marcos") {
    const ranks = selectMarcosDecoration(execution, ranking);
    return (ranks && makeRankingDecoration(ranking, ranks)) || { neutral: true, leaderIds: [], lastIds: [] };
  }
  if (key === "aras") {
    const ranks = selectArasDecoration(execution, ranking);
    return (ranks && makeRankingDecoration(ranking, ranks)) || { neutral: true, leaderIds: [], lastIds: [] };
  }
  if (key === "edas") {
    const ranks = selectEdasDecoration(execution, ranking);
    return (ranks && makeRankingDecoration(ranking, ranks)) || { neutral: true, leaderIds: [], lastIds: [] };
  }
  if (key === "borda") {
    const ranks = selectBordaDecoration(execution, ranking);
    return (ranks && makeRankingDecoration(ranking, ranks)) || { neutral: true, leaderIds: [], lastIds: [] };
  }
  if (key === "vikor") {
    const evidence = selectVikorFinalRanking(execution, ranking);
    return evidence && evidence.status !== "invalid" ? makeRankingDecoration(ranking, ranking.map((r) => r.position)) : null;
  }
  return key === "topsis" ? topsisDecoration(payload, execution, ranking) : null;
}
