import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CriterionSensitivity from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/CriterionSensitivity.jsx";
import { buildSensitivitySeries } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/sensitivitySeries.js";
import { previewCriterionWeights, readSensitivityContract } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/sensitivityWeights.js";
import { experimentalLabClient } from "../../../../../src/services/experimentalLab.service.js";

vi.mock("../../../../../src/services/experimentalLab.service.js", () => ({
  experimentalLabClient: { read: vi.fn(), sensitivity: vi.fn(), run: vi.fn() },
}));
vi.mock("react-chartjs-2", () => ({
  Line: ({ data, options }) => <div data-testid="sensitivity-chart" data-axis={options.scales.x.type} data-series={JSON.stringify(data.datasets)} />,
}));
const base = { hash: "base", weights: [0.6, 0.4], scores: [0.4, 0.6], ranks: [2, 1], ranking: [1, 0], discriminates: true };
const exact = { ...base, hash: "changed", weights: [0.8, 0.2], scores: [0.2, 0.8] };
const context = { issueId: "a".repeat(24), criteria: [{ id: "x", name: "Benefit" }, { id: "y", name: "Cost" }],
  alternatives: [{ id: "z", name: "A" }, { id: "a", name: "B" }] };
const contract = { version: 1, canRun: true, showLab: false, status: "disabled",
  base: { version: 1, stageResultId: "stage", executionAttemptId: "attempt", modelId: "model", snapshotHash: "snapshot" },
  criterionIds: ["x", "y"], alternativeIds: ["z", "a"], baseHash: "base", entries: [base] };
const response = { success: true, data: { version: 1, base: contract.base, entries: [base, exact],
  samples: [{ weight: 0.8, hash: "changed", status: "ready" }] } };
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

beforeEach(() => {
  experimentalLabClient.read.mockReset().mockResolvedValue({ success: true, data: contract });
  experimentalLabClient.sensitivity.mockReset().mockResolvedValue(response);
  experimentalLabClient.run.mockReset();
});

describe("Weight Sensitivity", () => {
  it("shows a read-only chart, exact accessible values and no experimental controls", async () => {
    render(<CriterionSensitivity context={context} />);
    await waitFor(() => expect(experimentalLabClient.sensitivity).toHaveBeenCalledWith(context.issueId, contract.base, "x"));
    await screen.findByTestId("sensitivity-chart");
    await waitFor(() => expect(screen.queryByText("Loading sensitivity samples…")).not.toBeInTheDocument());
    const chart = screen.getByTestId("sensitivity-chart");
    expect(chart).toHaveAttribute("data-axis", "linear");
    const lines = JSON.parse(chart.dataset.series);
    expect(lines[0]).toMatchObject({ pointRadius: 0, tension: 0, pointHitRadius: 7 });
    expect(lines[0].borderColor).not.toBe(lines[1].borderColor);
    expect(lines[0].data).toEqual([{ x: 0.6, y: 0.4 }, { x: 0.8, y: 0.2 }]);
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /Calculated weight/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Ranking for selected weights/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Exact sample values"));
    expect(await screen.findByRole("table")).toHaveTextContent("0.8");
    expect(experimentalLabClient.run).not.toHaveBeenCalled();
  });

  it("ignores stale requests after changing criterion and reports partial results", async () => {
    const old = deferred();
    experimentalLabClient.sensitivity.mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce({ ...response, data: { ...response.data, entries: [base], samples: [{ status: "invalid" }] } });
    render(<CriterionSensitivity context={context} labData={contract} />);
    const criterion = await screen.findByRole("combobox", { name: "Criterion" });
    fireEvent.mouseDown(criterion);
    fireEvent.click(screen.getByRole("option", { name: "Cost" }));
    expect(await screen.findByText(/Some samples are unavailable/)).toBeInTheDocument();
    await act(async () => old.resolve(response));
    expect(screen.getByRole("combobox", { name: "Criterion" })).toHaveTextContent("Cost");
    expect(experimentalLabClient.read).not.toHaveBeenCalled();
  });

  it("rejects mismatched tokens and offers retry", async () => {
    experimentalLabClient.sensitivity.mockResolvedValueOnce({ ...response, data: { ...response.data, base: { ...contract.base, snapshotHash: "old" } } });
    render(<CriterionSensitivity context={context} />);
    expect(await screen.findByText(/Sensitivity is unavailable/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(experimentalLabClient.sensitivity).toHaveBeenCalledTimes(2));
  });

  it("handles zero remaining weight and keeps ID colors stable", () => {
    expect(previewCriterionWeights([1, 0], 0, 0.5)).toBeNull();
    const parsed = readSensitivityContract(contract, context);
    expect(buildSensitivitySeries(parsed, [base], 0).map((s) => s.borderColor))
      .toEqual(buildSensitivitySeries(parsed, [exact, base], 0).map((s) => s.borderColor));
  });
});
