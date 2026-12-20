import { describe, expect, it, vi } from "vitest";

import { readTopsisInterpretationSamples } from "../../../modules/issues/experimentalLab/experimentalLabService.js";
import { resolveLabVector } from "../../../modules/issues/experimentalLab/weightContract.js";

const issue = { enableExperimentalLab: true, apiModelKey: "topsis" };
const execution = { attemptId: "official" };
const fixture = () => {
  const base = {
    criterionIds: ["c", "d"], alternativeIds: ["a", "b", "c"],
    vector: { hash: "base", weights: [0.5, 0.5] }, baseWeights: [0.5, 0.5],
    token: { executionAttemptId: "official" },
    baseOutcome: { ranking: [0, 1, 2], ranks: [1, 2, 3], scores: [0.7, 0.6, 0.3], discriminates: true },
  };
  const entry = (weight, values = {}) => ({ ...resolveLabVector(base, { criterionId: "c", weight }),
    ranking: [1, 2, 0], ranks: [3, 1, 2], scores: [0.3, 0.7, 0.7], discriminates: true, ...values });
  const readStoredLab = vi.fn(async () => ({ entries: [entry(0.1), entry(0.12), entry(0.2, { weights: [0, 1] })] }));
  return { loadBase: vi.fn(async () => base), readStoredLab };
};

describe("stored TOPSIS interpretation samples", () => {
  it("uses exact grid hits only, requires matching weights and keeps exact score ties", async () => {
    const result = await readTopsisInterpretationSamples(issue, execution, fixture());
    expect(result.criteria[0].eligible).toBe(11);
    expect(result.criteria[0].samples.map(({ weight, leaders }) => ({ weight, leaders }))).toEqual([
      { weight: 0.1, leaders: ["b", "c"] }, { weight: 0.5, leaders: ["a"] },
    ]);
  });

  it("does not read the cache for other models, disabled labs or unrelated attempts", async () => {
    const spies = fixture();
    await expect(readTopsisInterpretationSamples({ ...issue, apiModelKey: "borda" }, execution, spies)).resolves.toBeNull();
    await expect(readTopsisInterpretationSamples({ ...issue, enableExperimentalLab: false }, execution, spies)).resolves.toBeNull();
    expect(spies.loadBase).not.toHaveBeenCalled();
    await expect(readTopsisInterpretationSamples(issue, { attemptId: "other" }, spies)).resolves.toBeNull();
    expect(spies.readStoredLab).not.toHaveBeenCalled();
  });
});
