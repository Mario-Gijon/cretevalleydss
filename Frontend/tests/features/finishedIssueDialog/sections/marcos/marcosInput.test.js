import { describe, expect, it, vi } from "vitest";
import { validateValue } from "../../../../../src/features/decisionPlugins/evaluations/structures/alternativeCriteriaMatrix/operations/validateValue.js";
import { validateNumericContinuousEvaluation } from "../../../../../src/features/expressionDomains/types/numericContinuous/evaluation.js";
import { validateNumericDiscreteEvaluation } from "../../../../../src/features/expressionDomains/types/numericDiscrete/evaluation.js";

// Keep the real numeric validators and shared entry validation while limiting
// the catalog to the two numeric types used by this test.
vi.mock("../../../../../src/features/expressionDomains/index.js", async () => ({
  validateExpressionDomainEvaluation: (await import("../../../../../src/features/expressionDomains/validateExpressionDomainEvaluation.js")).validateExpressionDomainEvaluation,
}));
vi.mock("../../../../../src/features/expressionDomains/expressionDomainTypeCatalog", () => ({
  getExpressionDomainTypeOrThrow: (key) => ({ validateEvaluation: {
    numericContinuous: validateNumericContinuousEvaluation, numericDiscrete: validateNumericDiscreteEvaluation,
  }[key] }),
}));

describe("numeric matrix input", () => {
  it("validates the recorded numeric domain before MARCOS evaluates it", () => {
    const continuous = { typeKey: "numericContinuous", definition: { min: 0, max: 10 } };
    const discrete = { typeKey: "numericDiscrete", definition: { min: 0, max: 10, step: 2 } };
    expect(validateValue({ value: 0, expressionDomain: continuous })).toBe("");
    expect(validateValue({ value: 11, expressionDomain: continuous })).toMatch(/between 0 and 10/);
    expect(validateValue({ value: 3, expressionDomain: discrete })).toMatch(/step 2/);
    expect(validateValue({ value: 4, expressionDomain: discrete })).toBe("");
    expect(validateValue({ value: Infinity, expressionDomain: continuous })).toMatch(/valid number/);
  });
});
