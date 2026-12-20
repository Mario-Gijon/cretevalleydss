import { describe, expect, it } from "vitest";
import { buildResultsAnalysisSelectableOptions, buildResultsAnalysisWorkspaceData } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/buildResultsAnalysisWorkspaceData.js";

describe("saved VIKOR comparison", () => {
  it("selects the saved scenario alongside the official result", () => {
    const ranking = [{ alternativeId: "a", name: "Alpha", rank: 1, score: 1 },
      { alternativeId: "b", name: "Beta", rank: 2, score: 0 }];
    const payload = {
      issue: { id: "issue" }, alternatives: [{ id: "a", name: "Alpha" }, { id: "b", name: "Beta" }],
      models: { base: { id: "model", name: "VIKOR", technical: { apiModelKey: "vikor" } } },
      phaseResults: [{ stage: "alternativeEvaluation", phase: 0, standardizedOutput: { rankedAlternatives: ranking } }],
      scenarios: [{ id: "saved", name: "Strategy 75", targetModel: { id: "model", name: "VIKOR" },
        phaseResults: [{ phase: 0, standardizedOutput: { rankedAlternatives: ranking },
          rawOutput: { v: .75, vikorRanking: { version: 1 } }, requestSnapshot: { modelParameters: { v: .75 } } }] }],
    };
    expect(buildResultsAnalysisSelectableOptions(payload)).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: "saved", selectable: true }),
    ]));
    const workspace = buildResultsAnalysisWorkspaceData({ payload, selectedExecutionKeys: ["base", "saved"] });
    expect(workspace.mode).toBe("comparison");
    expect(workspace.selected[1]).toMatchObject({ key: "saved", modelApiKey: "vikor",
      rawOutput: { v: .75 }, ranking: [{ id: "a", position: 1 }, { id: "b", position: 2 }] });
  });
});
