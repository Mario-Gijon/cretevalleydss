import { describe, expect, it } from "vitest";
import evidence from "./fixtures/numeric-evidence.json";
import { assertBaseToken, buildWeightGrid, makeBaseContract, parseRunRequest,
  resolveLabVector, toEvidenceOrder } from "../../../modules/issues/experimentalLab/weightContract.js";
import { resolveExperimentalLabConfigOrThrow } from "../../../modules/issues/creation/resolveIssueCreationOptions.js";
import { buildManifestTechnicalProjection, validateSyncableManifestModel } from "../../../services/modelApi/modelManifest.mapper.js";

const capability = { version: 1, contract: "topsisNumericWeightsV1" };
export function fixture() {
  const issue = { _id: "issue", model: "model", apiModelKey: "arbitrary" };
  const stage = { _id: "stage", result: { rawOutput: { numericEvidence: structuredClone(evidence) } } };
  const attempt = { _id: "attempt", normalizedResult: { rawOutput: { numericEvidence: structuredClone(evidence) } },
    request: { body: { context: { issue: { inputContractVersion: 2 },
      criteria: evidence.base.criterionIds.map((id, i) => ({ id, type: evidence.base.directions[i] })),
      alternatives: evidence.base.alternativeIds.map((id) => ({ id })) },
    modelParameters: { weights: { x: .4, y: .35, z: .25 } } } } };
  return { issue, stage, attempt };
}

describe("experimental weights contract", () => {
  it("accepts the new capability only for VIKOR and keeps the TOPSIS contract separate", () => {
    const vikor = { modelKind: "issue", apiModelKey: "vikor", evaluationStructureKey: "alternativeCriteriaMatrix",
      usesCriteriaWeights: true, experimentalLabCapability: { version: 1, contract: "vikorNumericWeightsV1" } };
    expect(resolveExperimentalLabConfigOrThrow({ requested: true, model: vikor }).experimentalLabCapability)
      .toEqual(vikor.experimentalLabCapability);
    expect(() => resolveExperimentalLabConfigOrThrow({ requested: true, model: { ...vikor, apiModelKey: "other" } })).toThrow();
    expect(() => resolveExperimentalLabConfigOrThrow({ requested: true, model: { ...vikor, usesCriteriaWeights: false } })).toThrow();
  });
  it("uses explicit capabilities, validates manifest and rejects forged selection", () => {
    const model = { modelKind: "issue", evaluationStructureKey: "alternativeCriteriaMatrix",
      usesCriteriaWeights: true, experimentalLabCapability: capability };
    expect(buildManifestTechnicalProjection(model).experimentalLabCapability).toEqual(capability);
    expect(validateSyncableManifestModel({ ...model, experimentalLabCapability: { ...capability, version: 2 } }))
      .toContain("experimentalLabCapability");
    expect(resolveExperimentalLabConfigOrThrow({ requested: true, model }).enableExperimentalLab).toBe(true);
    expect(resolveExperimentalLabConfigOrThrow({ requested: false, model }).enableExperimentalLab).toBe(false);
    expect(() => resolveExperimentalLabConfigOrThrow({ requested: true, model: { ...model,
      apiModelKey: "topsis", experimentalLabCapability: null } })).toThrow();
  });

  it("includes the exact base and bounded one-dimensional vectors with canonical IDs", () => {
    const base = makeBaseContract(fixture());
    const grid = buildWeightGrid(base);
    expect(grid.vectors[0]).toEqual(base.vector);
    expect(grid.vectors.length).toBeLessThanOrEqual(34);
    expect(grid.truncated).toBe(false);
    const v = resolveLabVector(base, { criterionId: "x", weight: .8 });
    expect(v.weights[0]).toBeCloseTo(.8);
    expect(v.weights[1] / v.weights[2]).toBeCloseTo(.35 / .25);
    expect(toEvidenceOrder(base, v)).toEqual(v.weights);
    expect(resolveLabVector(base, { weights: [
      { criterionId: "z", weight: .25 }, { criterionId: "x", weight: .4 }, { criterionId: "y", weight: .35 },
    ] }).hash).toBe(base.vector.hash);
    for (const point of grid.vectors) {
      expect(resolveLabVector(base, { weights: base.criterionIds.map((criterionId, i) =>
        ({ criterionId, weight: point.weights[i] })) }).hash).toBe(point.hash);
    }
  });

  it("rejects forged fields, duplicates, invalid weights and unadjustable remainders", () => {
    const base = makeBaseContract(fixture());
    expect(() => resolveLabVector(base, { criterionId: "x", weight: NaN })).toThrow();
    expect(() => resolveLabVector(base, { criterionId: "x", weight: .4, scores: [] })).toThrow();
    expect(() => resolveLabVector(base, { weights: Array(3).fill({ criterionId: "x", weight: 1/3 }) })).toThrow();
    expect(() => resolveLabVector({ ...base, vector: { hash: "base", weights: [1, 0, 0] } },
      { criterionId: "x", weight: .5 })).toThrow(/redistributed/);
    expect(() => parseRunRequest({ base: base.token, input: {}, result: {} })).toThrow();
    expect(() => assertBaseToken(base.token, { ...base.token, snapshotHash: "stale" })).toThrow();
  });

  it("rejects evidence that does not match the official attempt", () => {
    const data = fixture();
    data.stage.result.rawOutput.numericEvidence.base.matrix[0][0]++;
    expect(() => makeBaseContract(data)).toThrow();
  });

  it("preserves official weights with accepted rounding while hashing normalized vectors", () => {
    const data = fixture();
    for (const e of [data.stage.result.rawOutput.numericEvidence, data.attempt.normalizedResult.rawOutput.numericEvidence]) {
      e.base.weights = [.333, .333, .333];
    }
    data.attempt.request.body.modelParameters.weights = { x: .333, y: .333, z: .333 };
    const base = makeBaseContract(data);
    expect(base.baseWeights).toEqual([.333, .333, .333]);
    expect(base.vector.weights.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(resolveLabVector(base, { weights: ["x", "y", "z"].map((criterionId) =>
      ({ criterionId, weight: .333 })) }).hash).toBe(base.vector.hash);
  });
});
