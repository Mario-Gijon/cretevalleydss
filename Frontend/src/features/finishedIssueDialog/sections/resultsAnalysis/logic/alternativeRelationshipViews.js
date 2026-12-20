import { buildAlternativeRelationshipsHeatmap } from "./buildAlternativeRelationshipsHeatmap.js";

const keyFor = (id) => typeof id === "string" ? `string:${id}`
  : typeof id === "number" && Number.isFinite(id) ? `number:${id}` : null;
const close = (a, b) => Math.abs(a - b) <= 1e-10;
const validScore = (score) => Number.isFinite(score) && score >= 0 && score <= 1;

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
    if (!entry || !validScore(entry.score) || entry.rank !== alternative.rank) return null;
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

export function buildRelationshipView(phase, execution) {
  const matrix = buildAlternativeRelationshipsHeatmap(phase);
  if (!matrix) return null;
  const modelKey = execution?.modelApiKey;
  if (modelKey !== "topsis") return { matrix, map: null };
  const phases = execution.genericAnalysis?.visualizations?.find((entry) => entry.type === "alternativeRelationships")?.phases;
  if (!Array.isArray(phases) || !phases.length) return { matrix, map: null };
  const scoreSets = phases.map((entry) => phaseScores(entry, execution));
  const currentIndex = phases.indexOf(phase);
  if (currentIndex < 0 || scoreSets.some((scores) => !scores)) return { matrix, map: null };
  const allScores = scoreSets.flatMap((scores) => [...scores.values()]);
  const range = Math.max(...allScores) - Math.min(...allScores);
  const scores = scoreSets[currentIndex];
  const alternatives = matrix.data.rows.map((row, i) => ({
    ...row, id: phase.alternatives[i].alternativeId, score: scores.get(row.key),
  }));
  if (alternatives.some((entry) => !validScore(entry.score))) return { matrix, map: null };
  const pairs = [];
  for (let i = 1; i < alternatives.length; i++) {
    for (let j = 0; j < i; j++) {
      const relative = matrix.data.values[i][j];
      const absolute = Math.abs(alternatives[i].score - alternatives[j].score);
      const expected = range <= 1e-12 ? 0 : Math.min(1, absolute / range);
      if (!Number.isFinite(relative) || !close(relative, expected)) return { matrix, map: null };
      pairs.push({ left: alternatives[j].key, right: alternatives[i].key, absolute, relative });
    }
  }
  return { matrix, map: { alternatives, pairs } };
}

export function relationshipNeighbors(map, selected) {
  return map.pairs.filter((pair) => pair.left === selected || pair.right === selected)
    .map((pair) => ({ ...pair, other: pair.left === selected ? pair.right : pair.left }))
    .sort((a, b) => a.absolute - b.absolute || a.other.localeCompare(b.other));
}
