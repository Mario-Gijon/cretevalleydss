import { describe, expect, it } from "vitest";
import { buildResultsAnalysisWorkspaceData } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/buildResultsAnalysisWorkspaceData.js";
import { buildFinishedIssuePayloadFixture } from "../../../../mocks/fixtures/finishedIssueDialog.fixtures.js";

describe("sensitivity selection", () => {
  it("requires the declared contract and final applied evidence, and never enables scenarios", () => {
    const payload = buildFinishedIssuePayloadFixture();
    payload.issue.id = "a".repeat(24);
    payload.models.base.name = "TOPSIS";
    payload.models.base.technical = { apiModelKey: "topsis" };
    const phases = payload.phaseResults.filter((phase) => phase.stage === "alternativeEvaluation");
    phases.forEach((phase) => { phase.rawOutput = { numericEvidence: { version: 1, base: { criterionIds: ["cost", "quality"], alternativeIds: ["a", "b"] } } }; });
    const select = (selectedExecutionKeys, selectedPhase = null) =>
      buildResultsAnalysisWorkspaceData({ payload, selectedExecutionKeys, selectedPhase }).selected;
    expect(select(["base"])[0].sensitivity).toBeNull();
    payload.issue.experimentalLabCapability = { version: 1, contract: "topsisNumericWeightsV1" };
    expect(select(["base"])[0].sensitivity.issueId).toBe(payload.issue.id);
    expect(select(["base"], 0)[0].sensitivity).toBeNull();
    expect(select(["scenario-ok"])[0].sensitivity).toBeNull();
    delete phases.at(-1).rawOutput.numericEvidence;
    expect(select(["base"])[0].sensitivity).toBeNull();
  });
});
