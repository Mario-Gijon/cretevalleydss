import { buildAlternativeRelationshipsHeatmap } from "./buildAlternativeRelationshipsHeatmap.js";

const keyFor = (id) => typeof id === "string" ? `string:${id}`
  : typeof id === "number" && Number.isFinite(id) ? `number:${id}` : null;
const close = (a, b) => Math.abs(a - b) <= 1e-10;
const validScore = (score) => Number.isFinite(score) && score >= 0 && score <= 1;

// Only capabilities with verified, comparable score units may expose absolute distances.
const absoluteScoreAdapters = new Map([["topsis", phaseScores]]);

// Match the stored result to the descriptor by phase and ID. Never use rank as a score.
function phaseScores(phase, execution) {
  if (!Array.isArray(phase?.alternatives)) return null;
  const results = (execution.phaseResults || []).filter((entry) => entry.phase === phase.phase);
  if (results.length !== 1) return null;
  const result = results[0];
  const ranking = result.standardizedOutput?.rankedAlternatives;
  if (!Array.isArray(ranking) || ranking.length !== phase.alternatives.length) return null;
  const byId = new Map(ranking.map((entry) => [keyFor(entry?.alternativeId), entry]));
  if (byId.has(null) || byId.size !== ranking.length) return null;
  const scores = new Map();
  for (const alternative of phase.alternatives) {
    const key = keyFor(alternative.alternativeId);
    const entry = byId.get(key);
    if (!entry || !validScore(entry.score) || entry.rank !== alternative.rank
      || (alternative.score != null && alternative.score !== entry.score)) return null;
    scores.set(key, entry.score);
  }
  const evidence = result.rawOutput?.numericEvidence;
  if (evidence != null) {
    const ids = evidence.base?.alternativeIds;
    if (evidence.version !== 1 || !Array.isArray(ids) || !Array.isArray(evidence.scores)
      || ids.length !== scores.size || evidence.scores.length !== ids.length
      || new Set(ids.map(keyFor)).size !== ids.length
      || ids.some((id, i) => !scores.has(keyFor(id)) || scores.get(keyFor(id)) !== evidence.scores[i])) return null;
  }
  return scores;
}

export function buildRelationshipViews(execution) {
  const phases = execution?.genericAnalysis?.visualizations?.find((entry) => entry.type === "alternativeRelationships")?.phases;
  if (!Array.isArray(phases)) return [];
  const adapter = absoluteScoreAdapters.get(execution.modelApiKey);
  const scoreSets = adapter ? phases.map((phase) => adapter(phase, execution)) : [];
  const allScores = scoreSets.filter(Boolean).flatMap((scores) => [...scores.values()]);
  const bounds = allScores.reduce(([min, max], score) => [Math.min(min, score), Math.max(max, score)], [Infinity, -Infinity]);
  const range = allScores.length ? bounds[1] - bounds[0] : 0;
  const completeRange = scoreSets.length === phases.length && scoreSets.every(Boolean);
  return phases.map((phase, index) => {
    const matrix = buildAlternativeRelationshipsHeatmap(phase);
    if (!matrix) return { phase, view: null };
    if (!completeRange) return { phase, view: { matrix, map: null } };
    const scores = scoreSets[index];
    const alternatives = matrix.data.rows.map((row, i) => ({
      ...row, id: phase.alternatives[i].alternativeId, rank: phase.alternatives[i].rank, score: scores.get(row.key),
    }));
    if (alternatives.some((entry) => !validScore(entry.score))) return { phase, view: { matrix, map: null } };
    const pairs = [];
    for (let i = 1; i < alternatives.length; i++) {
      for (let j = 0; j < i; j++) {
        const relative = matrix.data.values[i][j];
        const absolute = Math.abs(alternatives[i].score - alternatives[j].score);
        const expected = range <= 1e-12 ? 0 : Math.min(1, absolute / range);
        if (!Number.isFinite(relative) || !close(relative, expected)) return { phase, view: { matrix, map: null } };
        pairs.push({ left: alternatives[j].key, right: alternatives[i].key, absolute, relative });
      }
    }
    const values = alternatives.map((row) => alternatives.map((column) =>
      row.key === column.key ? null : Math.abs(row.score - column.score)));
    return { phase, view: { matrix, absoluteMatrix: { rows: matrix.data.rows, values },
      map: { alternatives, pairs, rangeZero: range === 0, rangeDegenerate: range > 0 && range <= 1e-12 } } };
  });
}

export function buildRelationshipView(phase, execution) {
  return buildRelationshipViews(execution).find((entry) => entry.phase === phase)?.view ?? null;
}

export function relationshipNeighbors(map, selected) {
  return map.pairs.filter((pair) => pair.left === selected || pair.right === selected)
    .map((pair) => ({ ...pair, other: pair.left === selected ? pair.right : pair.left }))
    .sort((a, b) => a.absolute - b.absolute || a.other.localeCompare(b.other));
}

export function relationshipLeaders(map) {
  const ranked = [...map.alternatives].sort((a, b) => a.rank - b.rank || a.key.localeCompare(b.key));
  if (!ranked.length) return [];
  const first = ranked[0];
  return ranked.filter((alternative) => alternative.rank === first.rank || alternative.score === first.score)
    .sort((a, b) => a.key.localeCompare(b.key));
}
