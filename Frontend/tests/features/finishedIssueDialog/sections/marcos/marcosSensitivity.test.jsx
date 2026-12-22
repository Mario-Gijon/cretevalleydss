import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DeclaredWeightSensitivity } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/declaredWeightAdapters.jsx";
import { marcosWeightAdapter } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/marcosWeightAdapter.js";
import { analysisPanelsFor } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/legacyAnalysisAdapters.jsx";
import { FinishedIssueDialogContext } from "../../../../../src/features/finishedIssueDialog/context/finishedIssueDialog.context";

const api = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("../../../../../src/services/numericSensitivity.service.js", () => ({ readNumericSensitivity: api.read }));
vi.mock("react-chartjs-2", () => ({ Line: ({ data, options, ...props }) => <div data-testid="marcos-chart"
  aria-label={props["aria-label"]} data-series={JSON.stringify(data.datasets)}
  data-tooltip={options.plugins.tooltip.callbacks.label({ dataset: { label: "A" }, raw: { x: .6, y: .9 } })} /> }));

// Generated and checked by the Python report and exact sampler test.
const { facts, samples } = JSON.parse(readFileSync(resolve(process.cwd(),
  "../DecisionModelsService/tests/fixtures/marcos_weight_view.json"), "utf8"));
const issue = { id: "1".repeat(24), enableExperimentalLab: false };
const execution = { key: "base", modelApiKey: "marcos", sourcePhase: facts.sourcePhase,
  stageAnalyses: { alternativeEvaluation: { analysis: { facts } } } };
const response = criterionId => ({ success: true, data: { ...samples[criterionId],
  base: { executionAttemptId: facts.attemptId, snapshotHash: "b".repeat(64) } } });
const page = (e = execution) => <FinishedIssueDialogContext.Provider value={{ dialog: { payload: { issue } } }}>
  <DeclaredWeightSensitivity execution={e} />
</FinishedIssueDialogContext.Provider>;
beforeEach(() => {
  api.read.mockReset();
  api.read.mockImplementation((_model, _id, query) => Promise.resolve(response(query.criterionId)));
});

describe("MARCOS read-only declared sensitivity", () => {
  it("renders Python's verified samples with exact values, selection and a pinned snapshot", async () => {
    expect(analysisPanelsFor([execution], "alternativeEvaluation")).toHaveLength(1);
    render(page());
    await waitFor(() => expect(screen.getByRole("table", { name: "Exact sample values" }).querySelectorAll("tbody tr")).toHaveLength(102));
    const first = facts.criteria[0], second = facts.criteria[1];
    const chart = screen.getByTestId("marcos-chart");
    const series = JSON.parse(chart.dataset.series);
    const official = samples[first.id].samples.find(s => s.weight === first.weight);
    expect(series[0].data.find(p => p.x === first.weight).y).toBe(official.scores[samples[first.id].alternativeIds.indexOf(facts.items[0].id)]);
    expect(chart.dataset.tooltip).toMatch(/MARCOS utility 0.9/);
    const group = screen.getByRole("group", { name: /arrows/i });
    group.focus(); fireEvent.keyDown(group, { key: "End" });
    expect(screen.getByText(/Criterion weight 1/)).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Criterion" }));
    fireEvent.click(screen.getByRole("option", { name: second.name }));
    await waitFor(() => expect(api.read).toHaveBeenLastCalledWith("marcos", issue.id, {
      criterionId: second.id, executionAttemptId: facts.attemptId, snapshotHash: "b".repeat(64),
    }, expect.any(AbortSignal)));
    expect(screen.queryByRole("button", { name: /save|lab/i })).not.toBeInTheDocument();
  });

  it("rejects malformed, changed and stale evidence and preserves undefined gaps", async () => {
    const adapter = marcosWeightAdapter({ issue }, facts);
    const criterion = facts.criteria[0];
    const changed = structuredClone(response(criterion.id));
    changed.data.samples.find(s => s.weight === criterion.weight).scores[0] = 0;
    const partial = structuredClone(response(criterion.id));
    partial.data.samples[0] = { weight: 0, status: "undefined", scores: null, ranks: null };
    api.read.mockResolvedValueOnce(changed).mockResolvedValueOnce({ success: true, data: { samples: [null] } })
      .mockResolvedValueOnce({ status: 409 }).mockResolvedValueOnce(partial);
    expect(await adapter.read(criterion)).toBeNull();
    expect(await adapter.read(criterion)).toBeNull();
    expect(await adapter.read(criterion)).toEqual({ status: "stale" });
    const result = await adapter.read(criterion);
    expect(result.partial).toBe(true);
    expect(result.entries[0].scores).toEqual(facts.items.map(() => null));
  });

  it("retries and requires reload when the snapshot changes", async () => {
    const [first, second] = facts.criteria;
    api.read.mockResolvedValueOnce({ status: 503 }).mockResolvedValueOnce(response(first.id))
      .mockResolvedValueOnce({ ...response(second.id), data: { ...response(second.id).data,
        base: { executionAttemptId: facts.attemptId, snapshotHash: "c".repeat(64) } } });
    render(page());
    await screen.findByText(/weight sensitivity is unavailable/i);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getByRole("table", { name: "Exact sample values" }).querySelectorAll("tbody tr")).toHaveLength(102));
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Criterion" }));
    fireEvent.click(screen.getByRole("option", { name: second.name }));
    await screen.findByText(/official execution changed/i);
    expect(screen.getByRole("table", { name: "Exact sample values" }).querySelectorAll("tbody tr")).toHaveLength(0);
  });

  it("hides unsupported contracts, historical data and scenarios", () => {
    const view = render(page());
    for (const e of [{ ...execution, key: "scenario:one" }, { ...execution, modelApiKey: "aras" },
      { ...execution, sourcePhase: 99 }, ...[{ available: false }, { attemptId: "invalid" }, { items: [] },
        { weightSensitivity: { ...facts.weightSensitivity, preference: "lower" } }]
        .map(change => ({ ...execution, stageAnalyses: { alternativeEvaluation: { analysis: { facts: { ...facts, ...change } } } } }))]) {
      view.rerender(page(e));
      expect(screen.queryByText("Weight Sensitivity")).not.toBeInTheDocument();
    }
  });
});
