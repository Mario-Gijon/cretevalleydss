import { createHash } from "node:crypto";
import { createBadRequestError } from "../../../utils/common/errors.js";

export const LAB_LIMITS = Object.freeze({
  gridVariants: 120, totalVariants: 152, bsonBytes: 1024 * 1024,
  criteria: 64, alternatives: 256, cells: 16384, concurrentClaims: 4,
});
const tolerance = 1e-12;
const stable = (value) => Array.isArray(value) ? value.map(stable)
  : record(value) ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]))
    : value;
const digest = (value) => createHash("sha256").update(JSON.stringify(stable(value))).digest("hex");
const bad = (message) => { throw createBadRequestError(message, { code: "LAB_INPUT_INVALID" }); };
const record = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const keysAre = (v, keys) => record(v) && Object.keys(v).length === keys.length
  && keys.every((key) => Object.hasOwn(v, key));
const finite = (v) => typeof v === "number" && Number.isFinite(v);
const weight = (v) => finite(v) && v >= 0 && v <= 1;
const idsValid = (ids, max) => Array.isArray(ids) && ids.length > 0 && ids.length <= max
  && ids.every((id) => typeof id === "string" && id.length > 0 && id.length <= 128)
  && new Set(ids).size === ids.length;

export function makeBaseContract({ issue, stage, attempt }) {
  const evidence = stage?.result?.rawOutput?.numericEvidence;
  const base = evidence?.base;
  const context = attempt?.request?.body?.context;
  const criteria = base?.criterionIds, alternatives = base?.alternativeIds;
  if (evidence?.version !== 1 || !idsValid(criteria, LAB_LIMITS.criteria)
    || !idsValid(alternatives, LAB_LIMITS.alternatives) || alternatives.length < 2
    || criteria.length * alternatives.length > LAB_LIMITS.cells
    || !Array.isArray(base.directions) || base.directions.length !== criteria.length
    || !base.directions.every((d) => d === "min" || d === "max")
    || !Array.isArray(base.weights) || base.weights.length !== criteria.length
    || !base.weights.every(weight) || !base.weights.some((w) => w > 0)
    || !Array.isArray(base.matrix) || base.matrix.length !== alternatives.length
    || !base.matrix.every((row) => Array.isArray(row) && row.length === criteria.length && row.every(finite))
    || !Array.isArray(context?.criteria) || !Array.isArray(context?.alternatives)
    || JSON.stringify(context.criteria.map((c) => c.id)) !== JSON.stringify(criteria)
    || JSON.stringify(context.alternatives.map((a) => a.id)) !== JSON.stringify(alternatives)
    || context.criteria.some((c, i) => {
      const direction = ["benefit", "max"].includes(c.type) ? "max"
        : ["cost", "min"].includes(c.type) ? "min" : null;
      return direction !== base.directions[i]
        || (context.issue?.inputContractVersion !== 2
          && !["numericDiscrete", "numericContinuous"].includes(c.expressionDomain?.typeKey));
    })
    || criteria.some((id, i) => attempt.request.body.modelParameters?.weights?.[id] !== base.weights[i])
    || JSON.stringify(stable(attempt?.normalizedResult?.rawOutput?.numericEvidence)) !== JSON.stringify(stable(evidence))) {
    throw new Error("The official numeric evidence is missing or inconsistent.");
  }
  validateOutcome(evidence, alternatives.length);
  const criterionIds = [...criteria].sort();
  const baseWeights = criterionIds.map((id) => base.weights[criteria.indexOf(id)]);
  const vector = makeVector(criterionIds, baseWeights, true);
  const token = {
    version: 1, stageResultId: String(stage._id), executionAttemptId: String(attempt._id),
    modelId: String(issue.model), snapshotHash: digest([String(issue._id), String(issue.model),
      issue.apiModelKey, String(stage._id), String(attempt._id), evidence]),
  };
  return {
    token, evidence, criterionIds, alternativeIds: [...alternatives], vector, baseWeights,
    rankingMode: context.issue?.inputContractVersion === 2 ? "competition" : "ordinal",
    baseOutcome: { scores: [...evidence.scores], ranking: [...evidence.ranking],
      ranks: [...evidence.ranks], discriminates: evidence.discriminates },
  };
}

export function validateOutcome(outcome, count) {
  if (!record(outcome) || !Array.isArray(outcome.scores) || outcome.scores.length !== count
    || !outcome.scores.every((s) => finite(s) && s >= 0 && s <= 1)
    || !Array.isArray(outcome.ranking) || outcome.ranking.length !== count
    || new Set(outcome.ranking).size !== count
    || !outcome.ranking.every((i) => Number.isInteger(i) && i >= 0 && i < count)
    || !Array.isArray(outcome.ranks) || outcome.ranks.length !== count
    || !outcome.ranks.every((r) => Number.isInteger(r) && r >= 1 && r <= count)
    || typeof outcome.discriminates !== "boolean") {
    throw new Error("Invalid numeric TOPSIS outcome.");
  }
}

export function makeVector(ids, values, normalizeBase = false) {
  if (values.length !== ids.length || !values.every(weight)) bad("Weights must be finite numbers in [0,1].");
  const sum = values.reduce((a, b) => a + b, 0);
  if (sum <= 0 || (!normalizeBase && Math.abs(sum - 1) > tolerance)) bad("Weights must sum to one.");
  // Canonicalize negative zero and floating point summation error deterministically.
  const scale = normalizeBase && Math.abs(sum - 1) > tolerance ? sum : 1;
  const normalized = values.map((v) => v === 0 ? 0 : v / scale);
  const maximum = Math.max(...normalized);
  const largest = normalized.findIndex((v) => maximum - v <= Number.EPSILON * 4);
  normalized[largest] = 1 - normalized.reduce((total, v, i) => total + (i === largest ? 0 : v), 0);
  const hash = digest(ids.map((id, i) => [id, normalized[i]]));
  return { hash, weights: normalized };
}

// A recorded MARCOS vector can sum to one within the native input tolerance.
// Its hash and official execution must preserve the recorded decimal values.
export function makeRecordedVector(ids, weights) {
  if (weights.length !== ids.length || !weights.every(weight) || !weights.some(v => v > 0)) bad("Invalid recorded weights.");
  return { hash: digest(ids.map((id, i) => [id, weights[i]])), weights: [...weights] };
}

function varyOne(base, criterionId, value, { equalRedistribution = false } = {}) {
  const index = base.criterionIds.indexOf(criterionId);
  if (index < 0 || !weight(value)) bad("A known criterion and a weight in [0,1] are required.");
  const weights = [...base.vector.weights];
  if (weights[index] === value || base.baseWeights[index] === value) return base.vector;
  const otherSum = weights.reduce((sum, w, i) => sum + (i === index ? 0 : w), 0);
  const remainder = 1 - value;
  if (remainder > 0 && otherSum === 0 && (!equalRedistribution || weights.length < 2))
    bad("The remaining weight cannot be redistributed proportionally.");
  for (let i = 0; i < weights.length; i++) {
    weights[i] = i === index ? value : remainder === 0 ? 0
      : otherSum === 0 ? remainder / (weights.length - 1) : weights[i] / otherSum * remainder;
  }
  return makeVector(base.criterionIds, weights);
}

export function resolveLabVector(base, input, options) {
  if (keysAre(input, ["criterionId", "weight"])) return varyOne(base, input.criterionId, input.weight, options);
  if (!keysAre(input, ["weights"]) || !Array.isArray(input.weights)
    || input.weights.length !== base.criterionIds.length) bad("Supply one criterion weight or a complete weights list.");
  const byId = new Map();
  for (const entry of input.weights) {
    if (!keysAre(entry, ["criterionId", "weight"]) || !base.criterionIds.includes(entry.criterionId)
      || byId.has(entry.criterionId) || !weight(entry.weight)) bad("Invalid or duplicate criterion weight.");
    byId.set(entry.criterionId, entry.weight);
  }
  const values = base.criterionIds.map((id) => byId.get(id));
  if (values.every((value, i) => value === base.baseWeights[i])) return base.vector;
  const vector = makeVector(base.criterionIds, values);
  return vector.hash === base.vector.hash ? base.vector : vector;
}

export function buildWeightGrid(base) {
  const vectors = new Map([[base.vector.hash, base.vector]]);
  let truncated = false;
  for (let step = 0; step <= 10; step++) {
    for (const id of base.criterionIds) {
      let vector;
      try { vector = varyOne(base, id, step / 10); }
      catch (error) {
        if (error.code === "LAB_INPUT_INVALID") continue;
        throw error;
      }
      if (vectors.has(vector.hash)) continue;
      if (vectors.size >= LAB_LIMITS.gridVariants) { truncated = true; continue; }
      vectors.set(vector.hash, vector);
    }
  }
  return { vectors: [...vectors.values()], truncated };
}

export function toEvidenceOrder(base, vector) {
  const byId = new Map(base.criterionIds.map((id, i) => [id, vector.weights[i]]));
  return base.evidence.base.criterionIds.map((id) => byId.get(id));
}

export function parseRunRequest(body) {
  if (!keysAre(body, ["base", "input"])
    || !keysAre(body.base, ["version", "stageResultId", "executionAttemptId", "modelId", "snapshotHash"])) {
    bad("A base token and an input are required.");
  }
  return body;
}

export function assertBaseToken(expected, supplied) {
  if (!supplied || Object.keys(expected).some((key) => expected[key] !== supplied[key])) {
    const error = createBadRequestError("The base execution has changed. Reload the lab.", { code: "LAB_BASE_STALE" });
    error.statusCode = 409;
    throw error;
  }
}
