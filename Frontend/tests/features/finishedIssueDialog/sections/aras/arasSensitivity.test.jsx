import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ArasWeightSensitivity from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/ArasWeightSensitivity.jsx";
import { DeclaredWeightSensitivity } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/declaredWeightAdapters.jsx";
import { analysisPanelsFor } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/legacyAnalysisAdapters.jsx";
import { arasWeightAdapter } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/arasWeightAdapter.js";
import { FinishedIssueDialogContext } from "../../../../../src/features/finishedIssueDialog/context/finishedIssueDialog.context";

const api = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("../../../../../src/services/numericSensitivity.service.js", () => ({ readNumericSensitivity: api.read }));
vi.mock("react-chartjs-2", () => ({ Line: ({ data, options, ...props }) => <div data-testid="aras-chart"
  aria-label={props["aria-label"]} data-series={JSON.stringify(data.datasets)}
  data-tooltip={options.plugins.tooltip.callbacks.label({ dataset: { label: "A" }, raw: { x: .6, y: .9 } })} /> }));

const issue = { id: "1".repeat(24), enableExperimentalLab: false };
const facts = { available: true, sourcePhase: 0, attemptId: "a".repeat(24),
  analysisCapabilities: ["criterionWeightSensitivityV1"],
  weightSensitivity: { version: 1, transport: "arasWeightsV1", recordedField: "score", min: 0, max: 1, preference: "higher" },
  criteria: [{ id: "x", name: "Benefit", weight: .333 }, { id: "y", name: "Cost", weight: .667 }],
  items: [{ id: "A", name: "A", score: .9, rank: 1 }, { id: "B", name: "B", score: .7, rank: 2 }] };
const execution = { key: "base", modelApiKey: "aras", sourcePhase: 0,
  stageAnalyses: { alternativeEvaluation: { analysis: { facts } } } };
const response = (criterionId) => ({ success: true, data: { version: 1, criterionId, alternativeIds: ["B", "A"],
  base: { executionAttemptId: facts.attemptId, snapshotHash: "b".repeat(64) },
  samples: [...Array.from({ length: 101 }, (_, i) => i / 100), criterionId === "x" ? .333 : .667]
    .sort((a, b) => a - b).map(weight => ({ weight, status: weight === 0 ? "undefined" : "valid",
      scores: weight === 0 ? null : [.7, .9], ranks: weight === 0 ? null : [2, 1] })) } });
const page = (e = execution, Component = DeclaredWeightSensitivity) =>
  <FinishedIssueDialogContext.Provider value={{ dialog: { payload: { issue } } }}><Component execution={e} /></FinishedIssueDialogContext.Provider>;
beforeEach(() => {
  api.read.mockReset();
  api.read.mockImplementation((_model, _id, query) => Promise.resolve(response(query.criterionId)));
});

describe("ARAS read-only weight sensitivity", () => {
  it("uses the declared full panel with exact samples, identity and a pinned selector", async () => {
    expect(analysisPanelsFor([execution], "alternativeEvaluation")).toHaveLength(1);
    render(page());
    await waitFor(() => expect(screen.getByRole("table", { name: "Exact sample values" }).querySelectorAll("tbody tr")).toHaveLength(102));
    const chart = screen.getByTestId("aras-chart");
    const series = JSON.parse(chart.dataset.series);
    expect(series[0].pointRadius).toBe(0);
    expect(series[0].pointHoverRadius).toBe(0);
    expect(series[0].spanGaps).toBe(false);
    expect(series[0].data[0]).toEqual({ x: 0, y: null });
    expect(series[0].data[34]).toEqual({ x: .333, y: .9 });
    expect(chart.dataset.tooltip).toMatch(/ARAS utility ratio 0.9/);
    const group = screen.getByRole("group", { name: /arrows/i });
    group.focus(); fireEvent.keyDown(group, { key: "End" });
    expect(screen.getByText(/Criterion weight 1/)).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Criterion" }));
    fireEvent.click(screen.getByRole("option", { name: "Cost" }));
    await waitFor(() => expect(api.read).toHaveBeenLastCalledWith("aras", issue.id, {
      criterionId: "y", executionAttemptId: facts.attemptId, snapshotHash: "b".repeat(64),
    }, expect.any(AbortSignal)));
    expect(screen.getByTestId("aras-chart")).toBe(chart);
    expect(screen.queryByRole("button", { name: /save|lab/i })).not.toBeInTheDocument();
  });

  it("rejects malformed or missing official samples and preserves off-grid weights", async () => {
    const adapter = arasWeightAdapter({ issue }, facts);
    const data = response("x").data;
    data.samples.splice(34, 1);
    api.read.mockResolvedValueOnce({ success: true, data })
      .mockResolvedValueOnce({ success: true, data: { ...response("x").data, samples: [null] } })
      .mockResolvedValueOnce({ status: 409 });
    expect(await adapter.read(facts.criteria[0])).toBeNull();
    expect(await adapter.read(facts.criteria[0])).toBeNull();
    expect(await adapter.read(facts.criteria[0])).toEqual({ status: "stale" });
  });

  it("handles failure, retry and changed snapshots", async () => {
    api.read.mockResolvedValueOnce({ success: true, data: { ...response("x").data,
      base: { executionAttemptId: "wrong", snapshotHash: "b".repeat(64) } } })
      .mockResolvedValueOnce(response("x"))
      .mockResolvedValueOnce({ success: true, data: { ...response("y").data,
        base: { executionAttemptId: facts.attemptId, snapshotHash: "c".repeat(64) } } });
    render(page());
    await screen.findByText(/weight sensitivity is unavailable/i);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getByRole("table", { name: "Exact sample values" }).querySelectorAll("tbody tr")).toHaveLength(102));
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Criterion" }));
    fireEvent.click(screen.getByRole("option", { name: "Cost" }));
    await screen.findByText(/official execution changed/i);
    expect(screen.getByRole("table", { name: "Exact sample values" }).querySelectorAll("tbody tr")).toHaveLength(0);
  });

  it("hides unsupported contracts, scenarios, models and unverified evidence", () => {
    const view = render(page());
    for (const e of [
      { ...execution, key: "scenario:one" }, { ...execution, modelApiKey: "edas" },
      { ...execution, sourcePhase: 1 },
      ...[{ available: false }, { attemptId: "invalid" }, { items: [] },
        { weightSensitivity: { ...facts.weightSensitivity, preference: "lower" } }]
        .map(change => ({ ...execution, stageAnalyses: { alternativeEvaluation: { analysis: { facts: { ...facts, ...change } } } } })),
    ]) {
      view.rerender(page(e));
      expect(screen.queryByText("Weight Sensitivity")).not.toBeInTheDocument();
    }
  });
});
