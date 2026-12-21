import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { selectRankingDecoration } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/selectRankingDecoration.js";
import { selectWaspasKeyFindings } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/selectWaspasKeyFindings.js";
import { compareVisualizationScales } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/compareVisualizationScales.js";
import { numericScoreScales } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/numericScoreScales.js";
import NumericWeightSensitivity, { validNumericSamples } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/NumericWeightSensitivity.jsx";
import WaspasLambdaSensitivity from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/WaspasLambdaSensitivity.jsx";
import { FinishedIssueDialogContext } from "../../../../../src/features/finishedIssueDialog/context/finishedIssueDialog.context";

const api = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("../../../../../src/services/numericSensitivity.service.js", () => ({ readNumericSensitivity: api.read }));
vi.mock("react-chartjs-2", () => ({ Line: ({ data, options }) => <div data-testid="curve"
  data-series={JSON.stringify(data.datasets)} data-max={options.scales.y.max} /> }));
const fixture = JSON.parse(readFileSync(resolve(process.cwd(), "../Backend/tests/issues/waspas/numericFixture.json"), "utf8"));
const raw = fixture.rawOutput, e = raw.waspasRanking, c = raw.waspasComponents;
const ranking = raw.collective_ranking.map((i) => ({ id: e.alternativeIds[i], name: e.alternativeIds[i],
  score: raw.collective_scores[i], position: e.ranks[i] }));
const execution = { key: "base", sourcePhase: 0, model: { technical: { apiModelKey: "waspas" } }, rawOutput: raw };
const facts = { available: true, sourcePhase: 0, attemptId: "a".repeat(24), lambda: .5, scaleDefined: true,
  criteria: [{ id: "x", name: "Benefit", weight: .6, varying: true }, { id: "y", name: "Cost", weight: .4, varying: true }],
  items: ranking.map((r) => { const i = e.alternativeIds.indexOf(r.id); return { ...r, rank: r.position, wsm: c.wsm[i], wpm: c.wpm[i] }; }) };
const analyzed = { ...execution, stageAnalyses: { alternativeEvaluation: { analysis: { facts } } } };
const response = (criterionId) => ({ success: true, data: { version: 1, criterionId, alternativeIds: e.alternativeIds,
  base: { executionAttemptId: facts.attemptId, snapshotHash: "b".repeat(64) },
  samples: Array.from({ length: 101 }, (_,i) => ({ weight: i/100, status: "valid", scores: raw.collective_scores, ranks: e.ranks })) } });
beforeEach(() => { api.read.mockReset(); api.read.mockImplementation((_model, _id, q) => Promise.resolve(response(q.criterionId))); });

describe("WASPAS presentation", () => {
  it("uses recorded ranks and rejects altered or historical evidence", () => {
    expect(selectRankingDecoration({}, execution, ranking)).toEqual({ allTied: false, leaderIds: [ranking[0].id], lastIds: [ranking.at(-1).id] });
    const bad = structuredClone(execution); bad.rawOutput.waspasRanking.scoreDecimals[0] = "0";
    expect(selectRankingDecoration({}, bad, ranking).neutral).toBe(true);
    delete bad.rawOutput.waspasRanking;
    expect(selectRankingDecoration({}, bad, ranking).neutral).toBe(true);
  });
  it("requires three phase-matched findings and compatible comparison references", () => {
    const cards = ["balance","components","tradeoff"].map((kind) => ({ kind, title: kind, text: kind }));
    const payload = { resultsAnalysis: { executions: [{ executionKey: "base", stageAnalyses: { alternativeEvaluation: {
      apiModelKey: "waspas", analysis: { facts: { interpretationFormat: "waspas-report-v1", sourcePhase: 0, keyFindings: cards } } } } }] } };
    expect(selectWaspasKeyFindings(payload, execution)).toEqual(cards);
    expect(selectWaspasKeyFindings(payload, { ...execution, sourcePhase: 1 })).not.toEqual(cards);
    const visualization = { key: "waspas-components", type: "bar", data: { categories: ["A"], series: [{ values: [1.5] }] } };
    const entries = [{ execution, visualization }, { execution, visualization }];
    expect(compareVisualizationScales({ executions: [execution,execution], entries }).warning).toBeNull();
    const other = structuredClone(execution); other.rawOutput.waspasRanking.lambda = 1;
    expect(compareVisualizationScales({ executions: [execution,other], entries }).warning).toMatch(/independently/);
  });
  it("keeps WASPAS bounds separate from unit-scale models and validates the official sample", () => {
    const data = response("x").data;
    expect(validNumericSamples(data, facts.criteria[0], facts, "waspas")).toBe(true);
    expect(validNumericSamples(data, facts.criteria[0], facts, "aras")).toBe(false);
    expect(numericScoreScales.edas()(1.1)).toBe(false);
    const filtered = { ...facts, lambda: 1, criteria: [{ id: "x", weight: .4, varying: true }, { id: "y", weight: .6, varying: false }] };
    const bounds = numericScoreScales.waspas(filtered, filtered.criteria[0], .4);
    expect(bounds(.4)).toBe(true); expect(bounds(.8)).toBe(true); expect(bounds(1)).toBe(false);
    data.samples[0].scores = [2.01,2,2];
    expect(validNumericSamples(data, facts.criteria[0], facts, "waspas")).toBe(false);
  });
  it("shows separate balance and weight charts and binds weight requests to the snapshot", async () => {
    render(<FinishedIssueDialogContext.Provider value={{ dialog: { payload: { issue: { id: "1".repeat(24) } } } }}>
      <WaspasLambdaSensitivity execution={analyzed} />
      <NumericWeightSensitivity execution={analyzed} model="waspas" />
    </FinishedIssueDialogContext.Provider>);
    expect(screen.getByText("Balance Sensitivity")).toBeInTheDocument();
    expect(screen.getByText("Weight Sensitivity")).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByTestId("curve")).toHaveLength(2));
    expect(screen.getAllByTestId("curve")[0].getAttribute("data-max")).toBe("2");
    const balance = JSON.parse(screen.getAllByTestId("curve")[0].getAttribute("data-series"));
    expect(balance[0].data[0].y).toBe(facts.items[0].wpm);
    expect(balance[0].data.at(-1).y).toBe(facts.items[0].wsm);
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Criterion" }));
    fireEvent.click(screen.getByRole("option", { name: "Cost" }));
    await waitFor(() => expect(api.read).toHaveBeenLastCalledWith("waspas", "1".repeat(24),
      { criterionId: "y", executionAttemptId: facts.attemptId, snapshotHash: "b".repeat(64) }, expect.any(AbortSignal)));
    expect(screen.queryByRole("button", { name: /save|lab/i })).not.toBeInTheDocument();
  });
});
