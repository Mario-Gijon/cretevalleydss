import { describe, expect, it } from "vitest";
import {
  buildScenarioCompatibilityMetadata,
  validateScenarioModelCompatibilityOrThrow,
} from "../../../modules/issues/scenarios/validateScenarioModelCompatibility.js";

const targetModel = {
  _id: "vikor", evaluationStructureKey: "alternativeCriteriaMatrix",
  supportsConsensus: false,
  supportedExpressionDomains: [{ typeKey: "numericContinuous" }, { typeKey: "numericDiscrete" }],
};
const issue = {
  model: "topsis", inputContractVersion: 1, evaluationStructureKey: "alternativeCriteriaMatrix",
  isConsensus: false, currentStage: "finished", active: false,
};
const domains = [{ _id: "risk", name: "Risk", typeKey: "numericContinuous" }];
const args = (overrides = {}) => ({
  issue, targetModel, issueDomainSnapshots: domains,
  targetModelSupportedExpressionDomains: targetModel.supportedExpressionDomains,
  targetRuntimeSnapshot: { targetEvaluationStructureKey: "alternativeCriteriaMatrix", targetSupportsConsensus: false },
  ...overrides,
});

describe("existing scenario guards with a VIKOR target", () => {
  it("accepts a compatible finished inactive v1 issue, including one numeric criterion", () => {
    expect(buildScenarioCompatibilityMetadata(args())).toMatchObject({ compatible: true, sameModel: false });
    expect(() => validateScenarioModelCompatibilityOrThrow(args())).not.toThrow();
  });
  it.each([
    [{ ...issue, inputContractVersion: 2 }, /Incompatible model/],
    [{ ...issue, active: true }, /inactive issues/],
    [{ ...issue, currentStage: "alternativeEvaluation" }, /finished issues/],
    [{ ...issue, evaluationStructureKey: "consensus" }, /Incompatible model/],
    [{ ...issue, isConsensus: true }, /Incompatible model/],
  ])("rejects an unsupported issue state", (changed, message) => {
    expect(() => validateScenarioModelCompatibilityOrThrow(args({ issue: changed }))).toThrow(message);
  });
  it("rejects unsupported domains without changing the existing guard", () => {
    const changed = [{ _id: "text", name: "Text", typeKey: "linguistic" }];
    expect(() => validateScenarioModelCompatibilityOrThrow(args({ issueDomainSnapshots: changed }))).toThrow(/Incompatible model/);
  });
});
