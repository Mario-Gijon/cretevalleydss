import { AppError, createBadRequestError } from "../../../utils/common/errors.js";
import { resolveLabVector, validateOutcome } from "./weightContract.js";

export const topsisSliderCurveKey = (base, criterionId) =>
  JSON.stringify(["topsis-slider-v1", base.token, base.rankingMode, criterionId]);

export function validateTopsisSlider(base, criterionId) {
  const index = base.criterionIds.indexOf(criterionId);
  if (index < 0 || !base.vector.weights.some((w, i) => i !== index && w > 0))
    throw createBadRequestError("This criterion cannot be redistributed.", { code: "LAB_INPUT_INVALID" });
  const n = base.alternativeIds.length, m = base.criterionIds.length;
  if (n > 64 || n * m * 101 > 2_000_000)
    throw new AppError("This slider exceeds the batch preview limit.", { statusCode: 422, code: "LAB_CURVE_LIMIT" });
}

// One criterion, one native batch. The caller authorizes the frozen base
// before entering the cache. Nothing here persists experiments.
export async function buildTopsisSliderCurve(base, criterionId, officialEntry, calculate) {
  validateTopsisSlider(base, criterionId);
  const vectors = [], seen = new Set(), samples = [];
  for (let step = 0; step <= 100; step++) {
    const weight = step / 100;
    try {
      const vector = resolveLabVector(base, { criterionId, weight });
      samples.push({ weight, hash: vector.hash });
      if (!seen.has(vector.hash)) { seen.add(vector.hash); vectors.push(vector); }
    } catch (error) {
      if (error.code !== "LAB_INPUT_INVALID") throw error;
      samples.push({ weight, status: "unavailable" });
    }
  }
  const variants = vectors.filter((v) => v.hash !== base.vector.hash);
  const calculated = variants.length ? await calculate(variants) : [];
  const byHash = new Map(calculated.map((entry) => [entry.hash, entry]));
  byHash.set(base.vector.hash, officialEntry);
  const entries = vectors.map((vector) => {
    const entry = byHash.get(vector.hash);
    if (!entry) throw new Error("The native slider result is incomplete.");
    validateOutcome(entry, base.alternativeIds.length);
    return { hash: vector.hash, weights: vector.weights, scores: entry.scores,
      ranking: entry.ranking, ranks: entry.ranks, discriminates: entry.discriminates };
  });
  return { version: 1, base: base.token, criterionId, samples, entries };
}
