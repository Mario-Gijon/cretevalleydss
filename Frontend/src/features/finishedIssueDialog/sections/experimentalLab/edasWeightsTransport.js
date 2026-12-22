import { privateWeightClients } from "../../../../services/experimentalLab.service.js";
import { sameLabBase } from "./topsisSliderPreview.js";

const unit = value => Number.isFinite(value) && value >= 0 && value <= 1;
const id = value => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
const hash = value => typeof value === "string" && /^[a-f\d]{64}$/.test(value);
const adapters = Object.freeze({
  edas: { unitLabel: "Appraisal", tolerance: 1e-12, includeModelId: true },
  aras: { unitLabel: "Utility ratio", tolerance: 1e-12 },
  marcos: { unitLabel: "Utility", tolerance: 0.0015, equalRedistribution: true },
});

export function readEdasEditorContract(data, payload, model = "edas") {
  const adapter = Object.hasOwn(adapters, model) ? adapters[model] : null;
  const token = data?.base, weights = data?.weights, alternatives = payload?.alternatives;
  if (!adapter || token?.version !== 1 || ![token.stageResultId, token.executionAttemptId, token.modelId].every(id)
    || token.modelId !== payload?.models?.base?.id
    || !hash(token.snapshotHash) || !hash(data?.hash) || !Array.isArray(weights) || weights.length < 2
    || weights.length > 32 || weights.some(w => typeof w?.criterionId !== "string" || !w.criterionId || !unit(w.weight))
    || new Set(weights.map(w => w.criterionId)).size !== weights.length
    || Math.abs(weights.reduce((sum, w) => sum + w.weight, 0) - 1) > adapter.tolerance
    || !Array.isArray(alternatives) || alternatives.length < 2 || alternatives.length > 64
    || alternatives.some(a => typeof a?.id !== "string" || !a.id || typeof a.name !== "string")
    || new Set(alternatives.map(a => a.id)).size !== alternatives.length) return null;
  const alternativeIds = data.alternativeIds ?? alternatives.map(a => a.id);
  if (!Array.isArray(alternativeIds) || alternativeIds.length !== alternatives.length
    || new Set(alternativeIds).size !== alternativeIds.length
    || alternativeIds.some(key => !alternatives.some(a => a.id === key))) return null;
  const criteria = payload?.criteria?.nodes;
  const criterionIds = weights.map(w => w.criterionId);
  const official = data.official;
  const validOfficial = validGridResult(official, weights.map(w => w.weight), alternatives.length);
  return { token, criterionIds, model, grid: data.grid ?? { status: "on-demand" },
    alternativeIds,
    criteria: criterionIds.map((key, i) => criteria?.find(c => c.id === key)?.name ?? `Criterion ${i + 1}`),
    alternatives: alternativeIds.map(key => alternatives.find(a => a.id === key).name), base: { ...(validOfficial ? official : {}), weights: weights.map(w => w.weight) },
    count: { criteria: weights.length, alternatives: alternatives.length } };
}

export function readEdasConfirmed(response, contract, input) {
  if (!response?.success) return { status: response?.status === 409 ? "stale" : "error", message: response?.message };
  const data = response.data;
  const expected = input.criterionId
    ? privateCriterionWeights(contract, contract.criterionIds.indexOf(input.criterionId), input.weight)
    : input.weights?.map(w => w.weight);
  if (!sameLabBase(data?.base, contract.token) || !hash(data?.hash)
    || typeof data?.confirmationToken !== "string" || !data.confirmationToken
    || !["ranked", "shared-lead", "no-discrimination"].includes(data.status)
    || !expected || !Array.isArray(data.weights) || data.weights.length !== contract.criterionIds.length
    || data.weights.some((w, i) => w?.criterionId !== contract.criterionIds[i] || !unit(w.weight)
      || Math.abs(w.weight - expected[i]) > 1e-12)
    || !Array.isArray(data.ranking) || data.ranking.length !== contract.alternativeIds.length) return { status: "error" };
  const ranking = [], scores = [], ranks = [];
  for (const row of data.ranking) {
    const index = contract.alternativeIds.indexOf(row?.alternativeId);
    if (index < 0 || ranking.includes(index) || !unit(row.score) || !Number.isInteger(row.rank)
      || row.rank < 1 || row.rank > contract.alternativeIds.length
      || (ranking.length && row.rank < ranks[ranking.at(-1)])) return { status: "error" };
    ranking.push(index); scores[index] = row.score; ranks[index] = row.rank;
  }
  if (ranks[ranking[0]] !== 1) return { status: "error" };
  return { status: "ready", value: { hash: data.hash, weights: data.weights.map(w => w.weight), ranking, scores, ranks,
    discriminates: data.status !== "no-discrimination", confirmationToken: data.confirmationToken } };
}

function validGridResult(entry, weights, n) {
  return typeof entry?.hash === "string" && hash(entry.hash) && Array.isArray(entry.weights)
    && entry.weights.length === weights.length && entry.weights.every((w, i) => unit(w) && Math.abs(w - weights[i]) <= 1e-12)
    && Array.isArray(entry.scores) && entry.scores.length === n && entry.scores.every(unit)
    && Array.isArray(entry.ranks) && entry.ranks.length === n
    && entry.ranks.every(r => Number.isInteger(r) && r >= 1 && r <= n)
    && Array.isArray(entry.ranking) && entry.ranking.length === n && new Set(entry.ranking).size === n
    && entry.ranking.every(i => Number.isInteger(i) && i >= 0 && i < n)
    && entry.ranks[entry.ranking[0]] === 1 && typeof entry.discriminates === "boolean";
}

export function privateCriterionWeights(contract, index, value) {
  const weights = contract.base.weights;
  if (index < 0 || !unit(value)) return null;
  if (value === weights[index]) return [...weights];
  const rest = weights.reduce((sum, w, i) => sum + (i === index ? 0 : w), 0);
  if (!rest) return value === 1 ? weights.map((_, i) => i === index ? 1 : 0)
    : adapters[contract.model]?.equalRedistribution && weights.length > 1
      ? weights.map((_, i) => i === index ? value : (1 - value) / (weights.length - 1)) : null;
  return weights.map((w, i) => i === index ? value : value === 1 ? 0 : w / rest * (1 - value));
}

export function readPrivateWeightCurve(data, contract, index) {
  if (data?.status !== "ready" || data.version !== 1 || !sameLabBase(data.base, contract.token)
    || data.criterionId !== contract.criterionIds[index]
    || !Array.isArray(data.alternativeIds) || data.alternativeIds.length !== contract.alternativeIds.length
    || data.alternativeIds.some((id, i) => id !== contract.alternativeIds[i])
    || !Array.isArray(data.samples) || !Array.isArray(data.entries)) return null;
  const expected = [...new Set([...Array.from({ length: 101 }, (_, i) => i / 100), contract.base.weights[index]])].sort((a,b) => a-b);
  if (data.samples.length !== expected.length || data.entries.length > expected.length) return null;
  const entries = new Map(data.entries.map(e => [e?.hash, e]));
  if (entries.size !== data.entries.length) return null;
  const samples = new Map();
  for (let i = 0; i < expected.length; i++) {
    const sample = data.samples[i];
    if (sample?.weight !== expected[i]) return null;
    const weights = privateCriterionWeights(contract, index, sample.weight);
    if (sample.status === "undefined" && sample.reason === "redistribution" && !weights) {
      samples.set(sample.weight, { gap: true }); continue;
    }
    const entry = entries.get(sample.hash);
    if (!weights || !entry) return null;
    if (entry.status === "undefined") { samples.set(sample.weight, { gap: true }); continue; }
    if (!validGridResult(entry, weights, contract.alternativeIds.length)) return null;
    samples.set(sample.weight, entry);
  }
  samples.source = data.source;
  return samples;
}

export function privateWeightsTransport(model) {
  if (!Object.hasOwn(privateWeightClients, model) || !Object.hasOwn(adapters, model)) return null;
  const client = privateWeightClients[model];
  const adapter = adapters[model];
  return Object.freeze({
    unitLabel: adapter.unitLabel,
    singleWeights: privateCriterionWeights,
    redistributionText: adapter.equalRedistribution
      ? "Other weights retain their proportions. When they are all zero, the remainder is shared equally."
      : "Other weights are redistributed proportionally to their base values.",
    async confirm(issueId, contract, input, signal) {
      return readEdasConfirmed(await client.preview(issueId, contract.token, input, signal), contract, input);
    },
    save(id, body) {
      if (adapter.includeModelId) return client.save(id, body);
      const { targetModelId, ...request } = body;
      return client.save(id, request);
    },
    async loadCurve(id, contract, criterionId, signal) {
      const response = await client.curve(id, contract.token, criterionId, signal);
      if (response?.status === 409) return { status: "stale", message: response.message };
      return response?.success ? (readPrivateWeightCurve(response.data, contract, contract.criterionIds.indexOf(criterionId))
        ?? { source: "unavailable" }) : { source: "unavailable" };
    },
  });
}
