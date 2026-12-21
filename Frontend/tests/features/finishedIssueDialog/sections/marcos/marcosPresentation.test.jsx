import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { selectRankingDecoration } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/selectRankingDecoration.js";
import { selectMarcosKeyFindings } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/selectMarcosKeyFindings.js";
import { compareVisualizationScales } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/compareVisualizationScales.js";
import NumericWeightSensitivity from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/NumericWeightSensitivity.jsx";
import { FinishedIssueDialogContext } from "../../../../../src/features/finishedIssueDialog/context/finishedIssueDialog.context";

const api = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("../../../../../src/services/numericSensitivity.service.js", () => ({ readNumericSensitivity: api.read }));
vi.mock("react-chartjs-2", () => ({ Line: ({ data }) => <div data-testid="curve" data-series={JSON.stringify(data.datasets)} /> }));
const cases = JSON.parse(readFileSync(resolve(process.cwd(), "../Backend/tests/issues/marcos/numericFixture.json"), "utf8"));
const result = cases.regular, e = result.rawOutput.marcosRanking;
const ranking = result.rankedAlternatives.map((r) => ({ id: r.alternativeId, name: r.name, score: r.score, position: r.rank }));
const execution = { key: "base", sourcePhase: 0, model: { technical: { apiModelKey: "marcos" } }, rawOutput: result.rawOutput };
const facts = { available: true, sourcePhase: 0, attemptId: "a".repeat(24),
  criteria: [{ id: "x", name: "Quality", weight: .6 }, { id: "y", name: "Cost", weight: .4 }],
  items: result.rankedAlternatives.map((r) => ({ id: r.alternativeId, name: r.name, rank: r.rank, score: r.score })) };
const response = (criterionId) => ({ success: true, data: { version: 1, criterionId, alternativeIds: e.alternativeIds,
  base: { executionAttemptId: facts.attemptId, snapshotHash: "b".repeat(64) },
  samples: Array.from({ length: 101 }, (_, i) => i === 100
    ? { weight: 1, status: "undefined", scores: null, ranks: null }
    : { weight: i/100, status: "valid", scores: result.rawOutput.collective_scores, ranks: e.ranks }) } });
const page = (f = facts) => <FinishedIssueDialogContext.Provider value={{ dialog: { payload: { issue: { id: "1".repeat(24) } } } }}>
  <NumericWeightSensitivity model="marcos" execution={{ ...execution,
    stageAnalyses: { alternativeEvaluation: { analysis: { facts: f } } } }} />
</FinishedIssueDialogContext.Provider>;
beforeEach(() => {
  api.read.mockReset();
  api.read.mockImplementation((_model, _id, q) => Promise.resolve(response(q.criterionId)));
});

describe("MARCOS presentation", () => {
  it("uses recorded tie groups and keeps historical or invalid evidence neutral", () => {
    expect(selectRankingDecoration({}, execution, ranking)).toEqual({ allTied: false, leaderIds: ["A"], lastIds: ["C"] });
    const tied = cases.sharedLead;
    const rows = tied.rankedAlternatives.map((r) => ({ id: r.alternativeId, position: r.rank, score: r.score }));
    expect(selectRankingDecoration({}, { ...execution, rawOutput: tied.rawOutput }, rows).leaderIds).toEqual(["A","B"]);
    const changed = structuredClone(execution); changed.rawOutput.marcosRanking.variant = "unknown";
    expect(selectRankingDecoration({}, changed, ranking).neutral).toBe(true);
    delete changed.rawOutput.marcosRanking;
    expect(selectRankingDecoration({}, changed, ranking).neutral).toBe(true);
  });
  it("requires three phase-matched findings and shares scales only for the same references", () => {
    const cards = ["ideal","tradeoff","reference"].map((kind) => ({ kind, title: kind, text: kind }));
    const payload = { resultsAnalysis: { executions: [{ executionKey: "base", stageAnalyses: {
      alternativeEvaluation: { apiModelKey: "marcos", analysis: { facts: {
        interpretationFormat: "marcos-report-v1", sourcePhase: 0, keyFindings: cards } } }
    } }] } };
    expect(selectMarcosKeyFindings(payload, execution)).toEqual(cards);
    expect(selectMarcosKeyFindings(payload, { ...execution, sourcePhase: 1 })).not.toEqual(cards);
    const visualization = { key: "marcos-weighted-contributions", type: "bar",
      data: { categories: ["A","Observed ideal"], series: [{ values: [.4,.6] }] } };
    const entries = [{ execution, visualization }, { execution, visualization }];
    expect(compareVisualizationScales({ executions: [execution, execution], entries }).warning).toBe(null);
    const other = structuredClone(execution); other.rawOutput.marcosRanking.weights = [.5,.5];
    expect(compareVisualizationScales({ executions: [execution, other], entries }).warning).toMatch(/independently/);
  });
  it("shows read-only sensitivity directly and binds later requests to the snapshot", async () => {
    render(page()); await screen.findByTestId("curve");
    expect(api.read).toHaveBeenCalledWith("marcos", "1".repeat(24), { criterionId: "x",
      executionAttemptId: facts.attemptId, snapshotHash: undefined }, expect.any(AbortSignal));
    expect(screen.queryByText(/undefined samples leave gaps/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "About Weight Sensitivity" }));
    expect(screen.getByRole("tooltip")).toHaveTextContent(/undefined samples leave gaps/i);
    fireEvent.keyDown(screen.getByRole("button", { name: "About Weight Sensitivity" }), { key: "Escape" });
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Criterion" }));
    fireEvent.click(screen.getByRole("option", { name: "Cost" }));
    await waitFor(() => expect(api.read).toHaveBeenLastCalledWith("marcos", "1".repeat(24), {
      criterionId: "y", executionAttemptId: facts.attemptId, snapshotHash: "b".repeat(64) }, expect.any(AbortSignal)));
    expect(screen.queryByRole("button", { name: /save|lab|explore/i })).not.toBeInTheDocument();
  });
  it("explains the single-criterion limit without requesting a grid", () => {
    render(page({ ...facts, criteria: [{ id: "x", name: "Quality", weight: 1 }] }));
    expect(screen.getByText(/single criterion/i)).toBeInTheDocument();
    expect(api.read).not.toHaveBeenCalled();
  });
});
