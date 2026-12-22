import { describe, expect, it, vi } from "vitest";
import { makeRecordedVector } from "../../../modules/issues/experimentalLab/weightContract.js";
import { privateGridPlan, calculatePrivateGrid, tryPreparePrivateWeightGrid } from "../../../modules/issues/experimentalLab/privateWeightGrid.js";
import { privateGridKey, PRIVATE_GRID_LIMITS } from "../../../modules/issues/experimentalLab/privateGridRepository.js";

function fixture(model, weights = [.613, .387]) {
  const criterionIds = ["x", "y"], alternativeIds = ["A", "B", "C"];
  const evidence = { version: 1, criterionIds, alternativeIds, directions: ["max", "min"], weights,
    exactMatrix: [["8/1", "5/1"], ["6/1", "4/1"], ["4/1", "6/1"]], ranks: [1, 2, 3], status: "ranked" };
  const vector = makeRecordedVector(criterionIds, weights);
  const issue = { _id: "1".repeat(24), model: "2".repeat(24), apiModelKey: model,
    enableExperimentalLab: true, active: false, currentStage: "finished",
    experimentalLabCapability: { version: 1, contract: model + "NumericWeightsV1" } };
  const token = { version: 1, stageResultId: "3".repeat(24), executionAttemptId: "4".repeat(24),
    modelId: issue.model, snapshotHash: "5".repeat(64) };
  return { issue, issueId: issue._id, token, criterionIds, alternativeIds, baseWeights: weights, vector, evidence,
    officialAttempt: { request: { body: { context: { issue: { inputContractVersion: 1 },
      alternatives: alternativeIds.map(id => ({ id })), criteria: criterionIds.map(id => ({ id,
        expressionDomain: { typeKey: "numericContinuous", definition: { min: 0, max: 10 } } })) },
      evaluations: [{ expert: { id: "e" }, payload: { A: { x: 8, y: 5 }, B: { x: 6, y: 4 }, C: { x: 4, y: 6 } } }] } } },
    officialStage: { result: { rawOutput: { collective_scores: [.9, .5, .1], collective_ranking: [0, 1, 2] } } } };
}

function nativeStub(base) {
  return { post: vi.fn(async (_url, body) => ({ data: { success: true, data: { version: 1,
    variants: body.variants.map(v => ({ hash: v.hash, status: "valid", scores: [.9, .5, .1],
      ranks: [1, 2, 3], ranking: [0, 1, 2], discriminates: true })) } } })) };
}

describe.each(["edas", "aras", "marcos"])("%s exact grid", model => {
  it("uses the signed single-weight vectors, official off-grid point and bounded batches", async () => {
    const base = fixture(model), plan = privateGridPlan(model, base);
    expect(plan.curves).toHaveLength(2);
    expect(plan.curves[0].samples).toHaveLength(102);
    expect(plan.curves[0].samples.find(s => s.weight === .613).hash).toBe(base.vector.hash);
    expect(new Set(plan.vectors.map(v => v.hash)).size).toBe(plan.vectors.length);
    const httpClient = nativeStub(base), result = await calculatePrivateGrid(model, base, plan, { httpClient });
    expect(result.status).toBe("ready");
    expect(result.metrics.uniqueVectors).toBe(plan.vectors.length);
    expect(httpClient.post).toHaveBeenCalledTimes(Math.ceil(plan.vectors.length / PRIVATE_GRID_LIMITS.batch));
    expect(httpClient.post.mock.calls.every(([url, body, options]) => url.endsWith("/" + model)
      && body.variants.length <= 32 && options.timeout <= 8000)).toBe(true);
    expect(result.entries.find(e => e.hash === base.vector.hash).weights).toEqual(base.baseWeights);
  });
  it("rejects malformed native results and binds storage to the snapshot and capability", async () => {
    const base = fixture(model), plan = privateGridPlan(model, base);
    await expect(calculatePrivateGrid(model, base, plan, { httpClient: { post: async () => ({
      data: { success: true, data: { version: 1, variants: [] } } }) } })).rejects.toMatchObject({ code: "LAB_CURVE_UNAVAILABLE" });
    const changed = structuredClone(base);
    changed.evidence.exactScores = ["1/2"];
    expect(privateGridKey(changed, model).scopeHash).not.toBe(privateGridKey(base, model).scopeHash);
    expect(() => privateGridKey({ ...base, issue: { ...base.issue, enableExperimentalLab: false } }, model)).toThrow();
  });
});

it("preserves MARCOS equal redistribution and leaves proportional redistribution undefined", () => {
  for (const model of ["edas", "aras", "marcos"]) {
    const base = fixture(model, [1, 0]), plan = privateGridPlan(model, base, [0]);
    const sample = plan.curves[0].samples.find(s => s.weight === .5);
    if (model === "marcos") expect(plan.vectors.find(v => v.hash === sample.hash).weights).toEqual([.5, .5]);
    else expect(sample).toMatchObject({ status: "undefined", reason: "redistribution" });
  }
});
it("declines excessive work and does no work when disabled or unregistered", async () => {
  const base = fixture("aras");
  base.alternativeIds = Array.from({ length: 64 }, (_, i) => String(i));
  expect(privateGridPlan("aras", base)).toBeNull();
  const httpClient = { post: vi.fn() };
  await tryPreparePrivateWeightGrid({ issue: { apiModelKey: "aras", enableExperimentalLab: false }, dependencies: { httpClient } });
  await tryPreparePrivateWeightGrid({ issue: { apiModelKey: "unknown", enableExperimentalLab: true }, dependencies: { httpClient } });
  expect(httpClient.post).not.toHaveBeenCalled();
});
