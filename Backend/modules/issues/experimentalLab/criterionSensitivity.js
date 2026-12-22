import { createBadRequestError } from "../../../utils/common/errors.js";
import { resolveLabVector } from "./weightContract.js";

// The caller supplies authorized, verified base evidence and storage operations.
export async function collectCriterionSamples({ base, criterionId }, { baseEntry, runTransientBatch }) {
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
  try {
    const results = await runTransientBatch(base, variants);
    for (const entry of results) entries.set(entry.hash, entry);
  } catch { /* Missing samples remain unavailable. */ }
  return { entries: [...entries.values()],
    samples: states.map((s) => s.status ? s : { ...s, status: entries.has(s.hash) ? "ready" : "unavailable" }) };
}
