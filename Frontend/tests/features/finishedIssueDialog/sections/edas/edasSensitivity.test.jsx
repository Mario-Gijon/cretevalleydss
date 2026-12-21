import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import EdasWeightSensitivity from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/EdasWeightSensitivity.jsx";
import { FinishedIssueDialogContext } from "../../../../../src/features/finishedIssueDialog/context/finishedIssueDialog.context";

const api = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("../../../../../src/services/edasSensitivity.service.js", () => ({ readEdasSensitivity: api.read }));
vi.mock("react-chartjs-2", () => ({ Line: ({ data, options, ...props }) => <div data-testid="edas-chart"
  aria-label={props["aria-label"]} data-series={JSON.stringify(data.datasets)}
  data-tooltip={options.plugins.tooltip.callbacks.label({ dataset: { label: "A" }, raw: { x: .6, y: 1 } })} /> }));

const facts = { available: true, sourcePhase: 0, attemptId: "a".repeat(24),
  criteria: [{ id: "x", name: "Benefit", weight: .6 }, { id: "y", name: "Cost", weight: .4 }],
  items: [{ id: "A", name: "A", score: 1, rank: 1 }, { id: "B", name: "B", score: .7, rank: 2 }] };
const execution = { key: "base", sourcePhase: 0, stageAnalyses: { alternativeEvaluation: { analysis: { facts } } } };
const response = (criterionId) => ({ success: true, data: { version: 1, criterionId, alternativeIds: ["A","B"],
  base: { executionAttemptId: facts.attemptId, snapshotHash: "b".repeat(64) },
  samples: Array.from({ length: 101 }, (_, i) => ({ weight: i / 100, status: i ? "valid" : "undefined",
    scores: i ? [1,.7] : null, ranks: i ? [1,2] : null })) } });
const page = (e = execution) => <FinishedIssueDialogContext.Provider value={{ dialog: { payload: { issue: { id: "1".repeat(24) } } } }}>
  <EdasWeightSensitivity execution={e} />
</FinishedIssueDialogContext.Provider>;
beforeEach(() => { api.read.mockReset(); api.read.mockImplementation((_id, query) => Promise.resolve(response(query.criterionId))); });

describe("EDAS weight sensitivity", () => {
  it("shows actual samples with gaps, keyboard access and a snapshot-bound selector", async () => {
    render(page());
    const chart = await screen.findByTestId("edas-chart");
    const series = JSON.parse(chart.dataset.series);
    expect(series[0].data[0]).toEqual({ x: 0, y: null });
    expect(series[0].data[60]).toEqual({ x: .6, y: 1 });
    expect(chart.dataset.tooltip).toMatch(/score 1/);
    const group = screen.getByRole("group", { name: /arrows/i });
    group.focus(); fireEvent.keyDown(group, { key: "End" });
    expect(screen.getByText(/Criterion weight 1/)).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Criterion" }));
    fireEvent.click(screen.getByRole("option", { name: "Cost" }));
    await waitFor(() => expect(api.read).toHaveBeenLastCalledWith("1".repeat(24), {
      criterionId: "y", executionAttemptId: facts.attemptId, snapshotHash: "b".repeat(64),
    }, expect.any(AbortSignal)));
    expect(screen.queryByRole("button", { name: /save|lab/i })).not.toBeInTheDocument();
  });
  it("rejects stale or forged responses and omits unsupported dimensions", async () => {
    api.read.mockResolvedValueOnce({ success: true, data: { ...response("x").data, base: { executionAttemptId: "wrong", snapshotHash: "b".repeat(64) } } });
    const view = render(page());
    await screen.findByText(/weight sensitivity is unavailable/i);
    expect(screen.queryByTestId("edas-chart")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByTestId("edas-chart");
    const tooLarge = { ...execution, stageAnalyses: { alternativeEvaluation: { analysis: {
      facts: { ...facts, items: Array.from({ length: 100 }, (_, i) => ({ id: String(i) })) },
    } } } };
    view.rerender(page(tooLarge));
    expect(screen.queryByText("Weight Sensitivity")).not.toBeInTheDocument();
  });
});
