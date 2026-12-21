import { describe, expect, it, vi } from "vitest";
import { sliderGridKey, SLIDER_GRID_LIMITS } from "../../../modules/issues/experimentalLab/sliderGridRepository.js";
import { buildVikorSliderGrids, sliderGridPlan, tryPrepareSliderGrids, vikorCriterionWeights } from "../../../modules/issues/experimentalLab/prepareSliderGrids.js";
import { resolveVikorWeightsStrategy } from "../../../modules/issues/experimentalLab/vikorStrategyContract.js";

const base = { issueId: "1".repeat(24), token: { version: 1, stageResultId: "2".repeat(24),
  executionAttemptId: "3".repeat(24), modelId: "4".repeat(24), snapshotHash: "a".repeat(64) },
  criterionIds: ["c0", "c1", "c2"], alternativeIds: ["a0", "a1", "a2"], officialV: .5,
  evidence: { base: { weights: [.325, .35, .325] } } };

describe("bounded exact slider grids", () => {
  it("scopes cache keys to the snapshot, model and ranking mode without changing official tokens", () => {
    const before = structuredClone(base.token);
    expect(sliderGridKey(base, "vikor")).not.toEqual(sliderGridKey({ ...base, rankingMode: "ordinal" }, "vikor"));
    expect(sliderGridKey(base, "vikor")).not.toEqual(sliderGridKey(base, "topsis"));
    expect(sliderGridKey(base, "vikor")).not.toEqual(sliderGridKey({ ...base, token: { ...base.token, snapshotHash: "b".repeat(64) } }, "vikor"));
    expect(base.token).toEqual(before);
  });

  it("plans only one-dimensional grids and rejects oversized work", async () => {
    const plan = sliderGridPlan(base, "vikor");
    expect(plan).toMatchObject({ indices: [0, 1, 2], points: 404, work: 3636 });
    expect(sliderGridPlan({ ...base, alternativeIds: Array(65).fill("a") }, "vikor")).toBeNull();
    expect(sliderGridPlan({ ...base, criterionIds: Array(9).fill("c") }, "vikor")).toBeNull();
    expect(SLIDER_GRID_LIMITS.bsonBytes).toBe(4 * 1024 * 1024);
    await expect(tryPrepareSliderGrids({ issue: { apiModelKey: "vikor", enableExperimentalLab: false } })).resolves.toBeUndefined();
  });

  it("anchors strategy and criterion curves to their original vector and v", async () => {
    const calls = [];
    const curves = await buildVikorSliderGrids(base, sliderGridPlan(base, "vikor"), async (variants) => {
      calls.push(variants);
      return variants.map(({ x }) => ({ x, scores: [.5, .5, .5], q: [.5, .5, .5], ranks: [1, 1, 1] }));
    });
    expect(calls).toHaveLength(4);
    expect(calls.every((v) => v.length === 101)).toBe(true);
    expect(calls[0][85]).toMatchObject({ v: .85, weights: [.325, .35, .325] });
    expect(calls[2][50]).toMatchObject({ v: .5, weights: [.25, .5, .25] });
    expect(curves.criteria[1].samples[50].weights).toEqual([.25, .5, .25]);
    expect(vikorCriterionWeights([1, 0], 0, .5)).toBeNull();
    const strategy = resolveVikorWeightsStrategy(base, { v: .85, weights: [.2, .7, .1] });
    expect(resolveVikorWeightsStrategy(base, { v: strategy.v, weights: strategy.weights })).toEqual(strategy);
    expect(() => resolveVikorWeightsStrategy(base, { v: .85, weights: [.2, .7, .2] })).toThrow();
    expect(() => resolveVikorWeightsStrategy(base, { v: .85, weights: [.2, .7, .1], scores: [1] })).toThrow();
  });

  it("rejects malformed grid evidence", async () => {
    await expect(buildVikorSliderGrids(base, sliderGridPlan(base, "vikor"),
      async () => [{ x: 0, scores: [1], q: [0], ranks: [1] }])).rejects.toThrow();
  });
});
