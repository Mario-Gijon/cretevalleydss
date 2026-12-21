import { describe, expect, it } from "vitest";
import { buildScenarioCompatibilityMetadata, validateScenarioModelCompatibilityOrThrow } from "../../../modules/issues/scenarios/validateScenarioModelCompatibility.js";

const args = () => ({
  issue: { model: "topsis", inputContractVersion: 1, evaluationStructureKey: "alternativeCriteriaMatrix",
    isConsensus: false, currentStage: "finished", active: false },
  targetModel: { _id: "borda", evaluationStructureKey: "alternativeCriteriaMatrix", supportsConsensus: false,
    supportedExpressionDomains: [{ typeKey: "numericContinuous" }, { typeKey: "numericDiscrete" }] },
  issueDomainSnapshots: [{ _id: "risk", name: "Risk", typeKey: "numericContinuous" }],
  targetRuntimeSnapshot: { targetEvaluationStructureKey: "alternativeCriteriaMatrix", targetSupportsConsensus: false },
  targetModelSupportedExpressionDomains: [{ typeKey: "numericContinuous" }, { typeKey: "numericDiscrete" }],
});

describe("existing scenario guards with a Borda target", () => {
  it("accepts a compatible finished numeric v1 issue", () => {
    expect(buildScenarioCompatibilityMetadata(args())).toMatchObject({ compatible: true, sameModel: false });
    expect(() => validateScenarioModelCompatibilityOrThrow(args())).not.toThrow();
  });
  it.each([{ inputContractVersion: 2 }, { isConsensus: true }, { evaluationStructureKey: "consensus" }])(
    "retains the existing incompatible-input guard for %j", (change) => {
      const input = args();
      Object.assign(input.issue, change);
      expect(buildScenarioCompatibilityMetadata(input).compatible).toBe(false);
    });
  it("rejects unsupported domains", () => {
    const input = args();
    input.issueDomainSnapshots[0].typeKey = "linguistic";
    expect(buildScenarioCompatibilityMetadata(input).compatible).toBe(false);
  });
});
