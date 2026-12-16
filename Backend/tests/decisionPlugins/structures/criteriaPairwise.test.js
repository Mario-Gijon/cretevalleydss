import { describe, expect, it } from "vitest";
import { EVALUATION_STRUCTURE_REGISTRY } from "../../../modules/decisionPlugins/evaluations/evaluationStructureRegistry.js";

const decisionContext = {
  leafCriteria: [
    { id: "quality", name: "Quality" },
    { id: "cost", name: "Cost", gisSource: { provider: "cretevalley-gis" } },
    { id: "delivery", name: "Delivery" },
  ],
};
const comparison = (criterionId, comparedCriterionId, value) => ({ criterionId, comparedCriterionId, value });
const complete = { comparisons: [
  comparison("quality", "cost", 3),
  comparison("quality", "delivery", 6),
  comparison("cost", "delivery", 2),
] };

describe("pairwise criteria decision structures", () => {
  const structure = EVALUATION_STRUCTURE_REGISTRY.criteriaPairwiseAHP;
  it("discovers both the reusable structure and persisted AHP contract", () => {
    expect(EVALUATION_STRUCTURE_REGISTRY.criteriaPairwise.stage).toBe("criteriaWeighting");
    expect(structure.stage).toBe("criteriaWeighting");
    expect(structure.remapCriterionIds).toBeTypeOf("function");
  });
  it("saves drafts and complete submissions and preserves GIS identities", async () => {
    const partial = { comparisons: complete.comparisons.slice(0, 1) };
    await expect(structure.save({ mode: "draft", payload: partial, decisionContext })).resolves.toEqual(partial);
    await expect(structure.save({ mode: "submit", payload: partial, decisionContext })).rejects.toThrow();
    await expect(structure.save({ mode: "submit", payload: complete, decisionContext })).resolves.toEqual(complete);
    await expect(structure.get({ payload: complete, decisionContext })).resolves.toEqual(complete);
  });
  it.each([
    [comparison("quality", "cost", 0)],
    [comparison("quality", "cost", Infinity)],
    [comparison("quality", "cost", NaN)],
    [comparison("quality", "cost", 1.5)],
    [comparison("quality", "quality", 1)],
    [comparison("quality", "unknown", 1)],
    [comparison("quality", "cost", 3), comparison("cost", "quality", 1 / 3)],
  ])("rejects malformed or repeated judgments", async (...comparisons) => {
    await expect(structure.save({ mode: "draft", payload: { comparisons }, decisionContext })).rejects.toThrow();
  });
  it("remaps both sides without depending on array positions", () => {
    const ids = new Map([["quality", "q"], ["cost", "c"], ["delivery", "d"]]);
    expect(structure.remapCriterionIds({ payload: complete, criterionIdMap: ids })).toEqual({
      comparisons: [comparison("q", "c", 3), comparison("q", "d", 6), comparison("c", "d", 2)],
    });
    expect(() => structure.remapCriterionIds({ payload: complete, criterionIdMap: new Map() })).toThrow();
  });
  it("keeps generic positive comparisons independent of the AHP scale", async () => {
    const payload = { comparisons: [comparison("quality", "cost", 1.5)] };
    await expect(EVALUATION_STRUCTURE_REGISTRY.criteriaPairwise.save({
      mode: "draft", payload, decisionContext,
    })).resolves.toEqual(payload);
  });
  it("supports one criterion without comparisons", async () => {
    await expect(structure.save({ mode: "submit", payload: { comparisons: [] },
      decisionContext: { leafCriteria: [decisionContext.leafCriteria[0]] },
    })).resolves.toEqual({ comparisons: [] });
  });
});
