import { describe, expect, it, vi } from "vitest";
import { createSliderCurveCache } from "../../../modules/issues/experimentalLab/sliderCurveCache.js";
import { buildTopsisSliderCurve, topsisSliderCurveKey, validateTopsisSlider } from "../../../modules/issues/experimentalLab/topsisSliderCurve.js";
import { resolveLabVector } from "../../../modules/issues/experimentalLab/weightContract.js";

const token = { version: 1, stageResultId: "stage", executionAttemptId: "attempt", modelId: "model", snapshotHash: "a".repeat(64) };
function fixture() {
  const base = { token, criterionIds: ["cost", "quality", "speed"], alternativeIds: ["a", "b", "c"],
    baseWeights: [.35, .4, .25], vector: { hash: "base", weights: [.35, .4, .25] } };
  const entry = { ...base.vector, scores: [.9, .5, .1], ranking: [0, 1, 2], ranks: [1, 2, 3], discriminates: true };
  return { base, entry };
}
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

describe("bounded read-only slider curves", () => {
  it("uses one native batch for one criterion, includes endpoints, and leaves the base unchanged", async () => {
    const { base, entry } = fixture(), before = structuredClone(base);
    // The production base hash is a canonical vector digest.
    base.vector = resolveLabVector(base, { weights: base.criterionIds.map((criterionId, i) => ({ criterionId, weight: base.baseWeights[i] })) });
    entry.hash = base.vector.hash;
    const calculate = vi.fn(async (vectors) => vectors.map((v) => ({ ...entry, hash: v.hash })));
    const curve = await buildTopsisSliderCurve(base, "cost", entry, calculate);
    expect(calculate).toHaveBeenCalledOnce();
    expect(calculate.mock.calls[0][0].length).toBeLessThanOrEqual(100);
    expect(curve.samples).toHaveLength(101);
    expect(curve.samples[0].weight).toBe(0);
    expect(curve.samples[100].weight).toBe(1);
    expect(curve.entries.find((e) => e.hash === curve.samples[100].hash).weights).toEqual([1, 0, 0]);
    expect(curve.entries.find((e) => e.hash === curve.samples[0].hash).weights[0]).toBe(0);
    expect(curve.base).toEqual(token);
    expect(base.baseWeights).toEqual(before.baseWeights);
    expect(base.token).toEqual(before.token);
  });

  it("rejects unknown, nonredistributable and oversized inputs before calculation", async () => {
    const { base, entry } = fixture(), calculate = vi.fn();
    expect(() => validateTopsisSlider(base, "unknown")).toThrow();
    expect(() => validateTopsisSlider({ ...base, vector: { weights: [1, 0, 0] } }, "cost")).toThrow();
    expect(() => validateTopsisSlider({ ...base, alternativeIds: Array(65).fill("a") }, "cost")).toThrow();
    await expect(buildTopsisSliderCurve(base, "unknown", entry, calculate)).rejects.toThrow();
    expect(calculate).not.toHaveBeenCalled();
  });

  it("scopes curves to the snapshot, ranking policy and criterion", () => {
    const { base } = fixture();
    const key = topsisSliderCurveKey(base, "cost");
    expect(topsisSliderCurveKey({ ...base, token: { ...base.token, snapshotHash: "new" } }, "cost")).not.toBe(key);
    expect(topsisSliderCurveKey({ ...base, rankingMode: "ordinal" }, "cost")).not.toBe(key);
    expect(topsisSliderCurveKey(base, "quality")).not.toBe(key);
  });

  it("does not cache incomplete results", async () => {
    const { base, entry } = fixture();
    await expect(buildTopsisSliderCurve(base, "cost", entry, async () => [])).rejects.toThrow(/incomplete/);
  });

  it("deduplicates in-flight work, bounds pending work and isolates version keys", async () => {
    let time = 0;
    const cache = createSliderCurveCache({ maxEntries: 2, maxBytes: 100, maxPending: 1, ttl: 10, now: () => time });
    const waiting = deferred(), load = vi.fn(() => waiting.promise);
    const a = cache("snapshot-a:cost", load), b = cache("snapshot-a:cost", load);
    await expect(cache("snapshot-b:cost", load)).rejects.toThrow(/busy/);
    waiting.resolve({ value: 1 });
    expect(await a).toEqual(await b);
    expect(load).toHaveBeenCalledOnce();
    const next = vi.fn(async () => ({ value: 2 }));
    await cache("snapshot-b:cost", next);
    await cache("snapshot-a:cost", next);
    await cache("snapshot-c:cost", next);
    await cache("snapshot-b:cost", next);
    expect(next).toHaveBeenCalledTimes(3);
    time = 11;
    await cache("snapshot-b:cost", next);
    expect(next).toHaveBeenCalledTimes(4);
  });

  it("releases a failed in-flight entry and never retains oversized results", async () => {
    const cache = createSliderCurveCache({ maxBytes: 5 });
    await expect(cache("a", async () => { throw Error("failed"); })).rejects.toThrow("failed");
    const load = vi.fn(async () => "oversized");
    await cache("a", load); await cache("a", load);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
