import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { selectRankingDecoration } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/selectRankingDecoration.js";
import { selectArasKeyFindings } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/selectArasKeyFindings.js";
import { compareVisualizationScales } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/compareVisualizationScales.js";
import NumericWeightSensitivity from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/NumericWeightSensitivity.jsx";
import { FinishedIssueDialogContext } from "../../../../../src/features/finishedIssueDialog/context/finishedIssueDialog.context";

const api = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("../../../../../src/services/numericSensitivity.service.js", () => ({ readNumericSensitivity: api.read }));
vi.mock("react-chartjs-2", () => ({ Line: ({ data }) => <div data-testid="curve" data-series={JSON.stringify(data.datasets)} /> }));
const ids = ["A","B","C"], scores = [12/13,11/13,22/39];
const evidence = { version: 1, alternativeIds: ids, criterionIds: ["x","y"], directions: ["max","min"],
  weights: [.6,.4], exactMatrix: [["8/1","5/1"],["6/1","4/1"],["4/1","6/1"]],
  exactScores: ["12/13","11/13","22/39"], ranks: [1,2,3], status: "ranked",
  leaderIndices: [0], lastIndices: [2], leaderIds: ["A"], lastIds: ["C"] };
const ranking = ids.map((id,i) => ({ id, name: id, score: scores[i], position: i+1 }));
const execution = { key: "base", sourcePhase: 0, model: { technical: { apiModelKey: "aras" } },
  rawOutput: { arasRanking: evidence, collective_scores: scores, collective_ranking: [0,1,2],
    collective_matrix: [[8,5],[6,4],[4,6]] } };
const facts = { available: true, sourcePhase: 0, attemptId: "a".repeat(24),
  criteria: [{ id: "x", name: "Benefit", weight: .6 }, { id: "y", name: "Cost", weight: .4 }],
  items: ids.map((id,i) => ({ id, name: id, score: scores[i], rank: i+1 })) };
const response = (criterionId) => ({ success: true, data: { version: 1, criterionId, alternativeIds: ids,
  base: { executionAttemptId: facts.attemptId, snapshotHash: "b".repeat(64) },
  samples: Array.from({ length: 101 }, (_, i) => ({ weight: i/100, status: "valid", scores, ranks: [1,2,3] })) } });
const page = () => <FinishedIssueDialogContext.Provider value={{ dialog: { payload: { issue: { id: "1".repeat(24) } } } }}>
  <NumericWeightSensitivity model="aras" execution={{ ...execution, stageAnalyses: { alternativeEvaluation: { analysis: { facts } } } }} />
</FinishedIssueDialogContext.Provider>;
beforeEach(() => { api.read.mockReset(); api.read.mockImplementation((_model, _id, q) => Promise.resolve(response(q.criterionId))); });

describe("ARAS presentation", () => {
  it("uses exact groups and keeps historical or altered evidence neutral", () => {
    expect(selectRankingDecoration({}, execution, ranking)).toEqual({ allTied: false, leaderIds: ["A"], lastIds: ["C"] });
    const altered = structuredClone(execution); altered.rawOutput.arasRanking.exactScores[0] = "1/1";
    expect(selectRankingDecoration({}, altered, ranking).neutral).toBe(true);
    delete altered.rawOutput.arasRanking;
    expect(selectRankingDecoration({}, altered, ranking).neutral).toBe(true);
  });
  it("requires three phase-matched findings", () => {
    const cards = ["contribution","ideal","tradeoff"].map((kind) => ({ kind, title: kind, text: kind }));
    const payload = { resultsAnalysis: { executions: [{ executionKey: "base", stageAnalyses: {
      alternativeEvaluation: { apiModelKey: "aras", analysis: { facts: { interpretationFormat: "aras-report-v1", sourcePhase: 0, keyFindings: cards } } }
    } }] } };
    expect(selectArasKeyFindings(payload, execution)).toEqual(cards);
    expect(selectArasKeyFindings(payload, { ...execution, sourcePhase: 1 })).not.toEqual(cards);
  });
  it("shares contribution scales only for identical reference sets", () => {
    const visualization = { key: "aras-weighted-contributions", type: "bar",
      data: { categories: ["A","Observed ideal"], series: [{ values: [.1,.2] }, { values: [.1,.2] }] } };
    const entries = [{ execution, visualization }, { execution, visualization }];
    expect(compareVisualizationScales({ executions: [execution, execution], entries }).warning).toBe(null);
    const other = structuredClone(execution); other.rawOutput.arasRanking.exactMatrix[0][0] = "9/1";
    expect(compareVisualizationScales({ executions: [execution, other], entries }).warning).toMatch(/independently/);
  });
  it("renders a keyboard-accessible read-only curve and binds subsequent requests to the snapshot", async () => {
    render(page()); await screen.findByTestId("curve");
    expect(api.read).toHaveBeenCalledWith("aras", "1".repeat(24), { criterionId: "x", executionAttemptId: facts.attemptId,
      snapshotHash: undefined }, expect.any(AbortSignal));
    const group = screen.getByRole("group", { name: /arrows/i });
    group.focus(); fireEvent.keyDown(group, { key: "End" });
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Criterion" }));
    fireEvent.click(screen.getByRole("option", { name: "Cost" }));
    await waitFor(() => expect(api.read).toHaveBeenLastCalledWith("aras", "1".repeat(24), {
      criterionId: "y", executionAttemptId: facts.attemptId, snapshotHash: "b".repeat(64) }, expect.any(AbortSignal)));
    expect(screen.queryByRole("button", { name: /save|lab/i })).not.toBeInTheDocument();
  });
});
