import { describe, expect, it } from "vitest";
import { validateCreatorCriteriaWeighting } from "../../../src/features/createIssue/logic/validateCreatorCriteriaWeighting";

const criteria = [{ id: "quality", name: "Quality" }, { id: "cost", name: "Cost" }];
const validate = (structure, payload) => validateCreatorCriteriaWeighting({
  config: { mode: "creatorApiModel", criteriaWeightingModelKey: "test", payload },
  models: [{ apiModelKey: "test", evaluationStructureKey: structure }],
  criteria, leafCriteria: criteria,
});

describe("creator preference validation", () => {
  it("validates AHP pairs and the Saaty scale", () => {
    expect(validate("criteriaPairwiseAHP", { comparisons: [] })).toMatch(/Complete every/);
    const comparison = { criterionId: "quality", comparedCriterionId: "cost", value: 3 };
    expect(validate("criteriaPairwiseAHP", { comparisons: [comparison] })).toBeNull();
    expect(validate("criteriaPairwiseAHP", { comparisons: [{ ...comparison, value: 1.5 }] })).toMatch(/invalid/);
    expect(validate("criteriaPairwiseAHP", { comparisons: [comparison, comparison] })).toMatch(/more than once/);
  });
  it("validates BWM and preference order completeness", () => {
    const bwm = { bestCriterionId: "quality", worstCriterionId: "cost",
      bestToOthers: { quality: 1, cost: 3 }, othersToWorst: { quality: 3, cost: 1 } };
    expect(validate("bestWorstCriteria", bwm)).toBeNull();
    expect(validate("bestWorstCriteria", { ...bwm, bestToOthers: { quality: 1, cost: "" } })).toMatch(/Complete/);
    expect(validate("criteriaPreferenceOrder", { criterionOrder: ["quality", "cost"] })).toBeNull();
    expect(validate("criteriaPreferenceOrder", { criterionOrder: ["quality"] })).toMatch(/Rank every/);
  });
  it("leaves expert and manual modes to their existing workflows", () => {
    expect(validateCreatorCriteriaWeighting({ config: { mode: "expertApiModel" }, criteria, leafCriteria: criteria })).toBeNull();
    expect(validateCreatorCriteriaWeighting({ config: { mode: "creatorManual" }, criteria, leafCriteria: criteria })).toBeNull();
  });
});
