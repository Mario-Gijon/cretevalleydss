import { describe, expect, it, vi } from "vitest";
import { resolveWaspasExperiment, waspasGridPlan, prepareWaspasGrid } from "../../../modules/issues/experimentalLab/waspasExperiments.js";
import { makeVector } from "../../../modules/issues/experimentalLab/weightContract.js";
import { hasWaspasExperiments, normalizeExperimentalLabCapability } from "../../../modules/decisionPlugins/experimentalLabCapability.js";
import { signWaspasPreview, verifyWaspasPreview, signWaspasConfirmation, verifyWaspasConfirmation,
  waspasOutcomeHash } from "../../../modules/issues/experimentalLab/waspasPreviewContract.js";

const ids = ["a","b","c"], weights = [.45,.35,.2];
const base = { token: { snapshotHash: "a".repeat(64) }, criterionIds: ids, baseWeights: weights,
  vector: makeVector(ids, weights, true), alternativeIds: ["A","B"],
  evidence: { criterionIds: ids, weights, lambda: .5 } };
const full = weights => ({ weights: ids.map((criterionId, i) => ({ criterionId, weight: weights[i] })) });

describe("WASPAS experiment contract", () => {
  it("requires the declared capability and does no work when disabled", async () => {
    const c = { version: 1, contract: "waspasNumericExperimentsV1" };
    expect(hasWaspasExperiments(c)).toBe(true);
    expect(normalizeExperimentalLabCapability(c, { apiModelKey: "waspas", modelKind: "issue",
      evaluationStructureKey: "alternativeCriteriaMatrix", usesCriteriaWeights: true })).toEqual(c);
    expect(() => normalizeExperimentalLabCapability(c, { apiModelKey: "other" })).toThrow();
    await expect(prepareWaspasGrid({ enableExperimentalLab: false })).resolves.toBeUndefined();
  });
  it("plans only univariate grids and resolves full vectors and balance independently", () => {
    const plan = waspasGridPlan(base);
    expect(plan).toHaveLength(401);
    expect(plan.every(v => v.lambda === .5 || JSON.stringify(v.weights) === JSON.stringify(weights))).toBe(true);
    const changed = resolveWaspasExperiment(base, { lambda: 0, weights: full([0, .5, .5]) });
    expect(changed.weights).toEqual([0,.5,.5]);
    expect(changed.lambda).toBe(0);
    expect(() => resolveWaspasExperiment(base, { lambda: 2, weights: full(weights) })).toThrow();
    expect(() => resolveWaspasExperiment(base, { lambda: .5, weights: full([1,1,1]) })).toThrow();
    expect(waspasGridPlan({ ...base, criterionIds: Array(9).fill("x") })).toBeNull();
    expect(() => resolveWaspasExperiment(base, { lambda: .5, other: full(weights) })).toThrow();
  });
  it("binds a preview to the user, execution, input, result and expiry", () => {
    vi.stubEnv("JWT_SECRET", "synthetic-test-secret");
    try {
      const variant = resolveWaspasExperiment(base, { lambda: .5, weights: full(weights) });
      const outcome = { scores: [1.5, 1.2], ranks: [1,2], ranking: [0,1], status: "ranked" };
      const token = signWaspasPreview({ base, variant, userId: "owner", outcome, now: 100 });
      const args = { base, variant, userId: "owner", now: 101 };
      expect(verifyWaspasPreview(token, args)).toBe(waspasOutcomeHash(outcome));
      const confirmation = signWaspasConfirmation({ base, variant, userId: "owner", outcome, now: 100 });
      expect(verifyWaspasConfirmation(confirmation, args)).toBe(waspasOutcomeHash(outcome));
      expect(() => verifyWaspasConfirmation(token, args)).toThrow();
      expect(() => verifyWaspasPreview(confirmation, args)).toThrow();
      expect(() => verifyWaspasConfirmation(confirmation, { ...args, now: 900100 })).toThrow();
      for (const changed of [{ userId: "other" }, { base: { token: { snapshotHash: "b".repeat(64) } } },
        { variant: { hash: "c".repeat(64) } }, { now: 900100 }])
        expect(() => verifyWaspasPreview(token, { ...args, ...changed })).toThrow();
      expect(() => verifyWaspasPreview(token + "x", args)).toThrow();
      expect(waspasOutcomeHash({ ...outcome, scores: [1.4,1.2] })).not.toBe(waspasOutcomeHash(outcome));
    } finally { vi.unstubAllEnvs(); }
  });
  it("keeps recorded nonunit weights when only the balance changes", () => {
    const recorded = [.3, .2, .1];
    const historical = { ...base, baseWeights: recorded, evidence: { ...base.evidence, weights: recorded },
      vector: makeVector(ids, recorded, true) };
    const result = resolveWaspasExperiment(historical, { lambda: 1, weights: full(recorded) });
    expect(result.weights).toEqual(recorded);
    expect(result.lambda).toBe(1);
    const normalized = historical.vector.weights;
    const changed = resolveWaspasExperiment(historical, { lambda: 1, weights: full(normalized) });
    expect(changed.weights).toEqual(normalized);
    expect(changed.hash).not.toBe(result.hash);
    expect(resolveWaspasExperiment(historical, { lambda: 1, weights: { criterionId: "a", weight: normalized[0] } }).weights)
      .toEqual(normalized);
  });
});
