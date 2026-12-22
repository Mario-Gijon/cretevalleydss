import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import EdasWeightSensitivity from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/EdasWeightSensitivity.jsx";
import { DeclaredWeightSensitivity } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/declaredWeightAdapters.jsx";
import { analysisPanelsFor } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/legacyAnalysisAdapters.jsx";
import { edasWeightAdapter } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/edasWeightAdapter.js";
import { FinishedIssueDialogContext } from "../../../../../src/features/finishedIssueDialog/context/finishedIssueDialog.context";

const api = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("../../../../../src/services/edasSensitivity.service.js", () => ({ readEdasSensitivity: api.read }));
vi.mock("react-chartjs-2", () => ({ Line: ({ data, options, ...props }) => <div data-testid="edas-chart"
  aria-label={props["aria-label"]} data-series={JSON.stringify(data.datasets)}
  data-tooltip={options.plugins.tooltip.callbacks.label({ dataset: { label: "A" }, raw: { x: .6, y: 1 } })} /> }));

const facts = { available: true, sourcePhase: 0, attemptId: "a".repeat(24),
  analysisCapabilities: ["criterionWeightSensitivityV1"],
  weightSensitivity: { version: 1, transport: "edasWeightsV1", recordedField: "score", min: 0, max: 1, preference: "higher" },
  criteria: [{ id: "x", name: "Benefit", weight: .6 }, { id: "y", name: "Cost", weight: .4 }],
  items: [{ id: "A", name: "A", score: 1, rank: 1 }, { id: "B", name: "B", score: .7, rank: 2 }] };
const execution = { key: "base", modelApiKey: "edas", sourcePhase: 0, stageAnalyses: { alternativeEvaluation: { analysis: { facts } } } };
const response = (criterionId) => ({ success: true, data: { version: 1, criterionId, alternativeIds: ["A","B"],
  base: { executionAttemptId: facts.attemptId, snapshotHash: "b".repeat(64) },
  samples: Array.from({ length: 101 }, (_, i) => ({ weight: i / 100, status: i ? "valid" : "undefined",
    scores: i ? [1,.7] : null, ranks: i ? [1,2] : null })) } });
const page = (e = execution, Component = EdasWeightSensitivity) => <FinishedIssueDialogContext.Provider value={{ dialog: { payload: { issue: { id: "1".repeat(24), enableExperimentalLab: false } } } }}>
  <Component execution={e} />
</FinishedIssueDialogContext.Provider>;
beforeEach(() => { api.read.mockReset(); api.read.mockImplementation((_id, query) => Promise.resolve(response(query.criterionId))); });

describe("EDAS weight sensitivity", () => {
  it("requires the exact off-grid official sample and reports a stale response", async () => {
    const offGrid = { ...facts, criteria: [{ ...facts.criteria[0], weight: .333 }, { ...facts.criteria[1], weight: .667 }] };
    const adapter = edasWeightAdapter({ issue: { id: "1".repeat(24) } }, offGrid);
    const data = response("x").data;
    data.samples.splice(34, 0, { weight: .333, status: "valid", scores: [1, .7], ranks: [1, 2] });
    api.read.mockResolvedValueOnce({ success: true, data });
    const result = await adapter.read(offGrid.criteria[0]);
    expect(result.entries).toHaveLength(102);
    expect(result.entries[34]).toEqual({ weights: [.333], scores: [1, .7] });
    expect(result.entries[0].scores).toEqual([null, null]);
    data.samples.splice(34, 1);
    api.read.mockResolvedValueOnce({ success: true, data }).mockResolvedValueOnce({ status: 409 });
    expect(await adapter.read(offGrid.criteria[0])).toBeNull();
    expect(await adapter.read(offGrid.criteria[0])).toEqual({ status: "stale" });
  });
  it("routes the declared read-only capability with Lab off and rejects a forged contract", async () => {
    const panels = analysisPanelsFor([execution], "alternativeEvaluation");
    expect(panels).toHaveLength(1);
    const view = render(page(execution, DeclaredWeightSensitivity));
    await waitFor(() => expect(screen.getByRole("table", { name: "Exact sample values" }).querySelectorAll("tbody tr")).toHaveLength(101));
    expect(screen.queryByRole("button", { name: /save|lab/i })).not.toBeInTheDocument();
    const invalid = { ...facts, weightSensitivity: { ...facts.weightSensitivity, preference: "lower" } };
    view.rerender(page({ ...execution, stageAnalyses: { alternativeEvaluation: { analysis: { facts: invalid } } } }, DeclaredWeightSensitivity));
    expect(screen.queryByText("Weight Sensitivity")).not.toBeInTheDocument();
  });
  it("shows actual samples with gaps, keyboard access and a snapshot-bound selector", async () => {
    render(page());
    const chart = await screen.findByTestId("edas-chart");
    await waitFor(() => expect(screen.getByRole("table", { name: "Exact sample values" }).querySelectorAll("tbody tr")).toHaveLength(101));
    const series = JSON.parse(chart.dataset.series);
    expect(series[0].data[0]).toEqual({ x: 0, y: null });
    expect(series[0].data[60]).toEqual({ x: .6, y: 1 });
    expect(chart.dataset.tooltip).toMatch(/EDAS appraisal 1/);
    const table = screen.getByRole("table", { name: "Exact sample values" });
    expect(table.querySelector("tbody tr").textContent).toMatch(/Unavailable/);
    const group = screen.getByRole("group", { name: /arrows/i });
    group.focus(); fireEvent.keyDown(group, { key: "End" });
    expect(screen.getByText(/Criterion weight 1/)).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Criterion" }));
    fireEvent.click(screen.getByRole("option", { name: "Cost" }));
    await waitFor(() => expect(api.read).toHaveBeenLastCalledWith("1".repeat(24), {
      criterionId: "y", executionAttemptId: facts.attemptId, snapshotHash: "b".repeat(64),
    }, expect.any(AbortSignal)));
    expect(screen.getByTestId("edas-chart")).toBe(chart);
    expect(screen.queryByRole("button", { name: /save|lab/i })).not.toBeInTheDocument();
  });
  it("rejects stale or forged responses and omits unsupported dimensions", async () => {
    api.read.mockResolvedValueOnce({ success: true, data: { ...response("x").data, base: { executionAttemptId: "wrong", snapshotHash: "b".repeat(64) } } });
    const view = render(page());
    await screen.findByText(/weight sensitivity is unavailable/i);
    expect(screen.getByRole("table", { name: "Exact sample values" }).querySelectorAll("tbody tr")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getByRole("table", { name: "Exact sample values" }).querySelectorAll("tbody tr")).toHaveLength(101));
    const tooLarge = { ...execution, stageAnalyses: { alternativeEvaluation: { analysis: {
      facts: { ...facts, items: Array.from({ length: 100 }, (_, i) => ({ id: String(i) })) },
    } } } };
    view.rerender(page(tooLarge));
    expect(screen.queryByText("Weight Sensitivity")).not.toBeInTheDocument();
  });
  it("rejects a changed snapshot and hides sensitivity for scenarios or unverified evidence", async () => {
    api.read.mockResolvedValueOnce(response("x")).mockResolvedValueOnce({ success: true, data: {
      ...response("y").data, base: { executionAttemptId: facts.attemptId, snapshotHash: "c".repeat(64) },
    } });
    const view = render(page());
    await waitFor(() => expect(screen.getByRole("table", { name: "Exact sample values" }).querySelectorAll("tbody tr")).toHaveLength(101));
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Criterion" }));
    fireEvent.click(screen.getByRole("option", { name: "Cost" }));
    await screen.findByText(/official execution changed/i);
    expect(screen.getByRole("table", { name: "Exact sample values" }).querySelectorAll("tbody tr")).toHaveLength(0);
    view.rerender(page({ ...execution, key: "scenario:one" }));
    expect(screen.queryByText("Weight Sensitivity")).not.toBeInTheDocument();
    const unavailable = { ...facts, available: false };
    view.rerender(page({ ...execution, stageAnalyses: { alternativeEvaluation: { analysis: { facts: unavailable } } } }));
    expect(screen.queryByText("Weight Sensitivity")).not.toBeInTheDocument();
  });
});
