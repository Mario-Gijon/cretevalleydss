import { createBadRequestError } from "../../../utils/common/errors.js";
import { resolveLabVector } from "./weightContract.js";

// The caller supplies authorized, verified base evidence and storage operations.
export async function collectCriterionSamples({ base, criterionId, enabled }, operations) {
  const { baseEntry, readLab, initializeLab, claimVariants, computeClaim, runTransientBatch, verifyStoredEntry } = operations;
  if (!base.criterionIds.includes(criterionId)) throw createBadRequestError("Unknown criterion.");
  const states = [], vectors = new Map([[base.vector.hash, base.vector]]);
  for (let step = 0; step <= 10; step++) {
    const weight = step / 10;
    try {
      const vector = resolveLabVector(base, { criterionId, weight });
      vectors.set(vector.hash, vector);
      states.push({ weight, hash: vector.hash });
    } catch (error) {
      if (error.code !== "LAB_INPUT_INVALID") throw error;
      states.push({ weight, status: "invalid" });
    }
  }
  const list = [...vectors.values()];
  const entries = new Map([[base.vector.hash, baseEntry(base)]]);
  const variants = list.filter((v) => v.hash !== base.vector.hash);
  if (enabled) {
    const lab = await readLab(base) || await initializeLab(base);
    const missing = [];
    for (const vector of variants) {
      const hit = lab.entries.find((entry) => entry.hash === vector.hash);
      if (hit) {
        try { verifyStoredEntry(hit, vector, base); entries.set(hit.hash, hit); }
        catch { /* Invalid stored evidence is not returned as a sample. */ }
      } else missing.push(vector);
    }
    if (missing.length) {
      const claim = await claimVariants(base, missing);
      for (const hit of claim.hits) {
        const vector = missing.find((v) => v.hash === hit.hash);
        try { verifyStoredEntry(hit, vector, base); entries.set(hit.hash, hit); } catch { /* Invalid evidence. */ }
      }
      if (claim.claimed.length) {
        try {
          const results = await computeClaim(base, claim);
          const weights = new Map(claim.claimed.map((v) => [v.hash, v.weights]));
          for (const result of results || []) entries.set(result.hash, { ...result, weights: weights.get(result.hash) });
        } catch { /* Missing samples remain unavailable. */ }
      }
    }
  } else {
    try {
      const results = await runTransientBatch(base, variants);
      for (const entry of results) entries.set(entry.hash, entry);
    } catch { /* Missing samples remain unavailable. */ }
  }
  return { entries: [...entries.values()],
    samples: states.map((s) => s.status ? s : { ...s, status: entries.has(s.hash) ? "ready" : "unavailable" }) };
}
