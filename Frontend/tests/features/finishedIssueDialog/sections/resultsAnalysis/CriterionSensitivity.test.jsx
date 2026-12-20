import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CriterionSensitivity from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/CriterionSensitivity.jsx";
import { buildSensitivitySeries } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/sensitivitySeries.js";
import { criterionSamples, previewCriterionWeights, readSensitivityContract } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/sensitivityWeights.js";
import { experimentalLabClient } from "../../../../../src/services/experimentalLab.service.js";

vi.mock("../../../../../src/services/experimentalLab.service.js", () => ({
  experimentalLabClient: { read: vi.fn(), run: vi.fn() },
}));
vi.mock("react-chartjs-2", () => ({
  Line: ({ data, options }) => <div data-testid="sensitivity-chart" data-axis={options.scales.x.type}
    data-series={JSON.stringify(data.datasets)} />,
}));

const base = { hash: "base", weights: [0.6, 0.4], scores: [0.4, 0.6], ranks: [2, 1], ranking: [1, 0], discriminates: true };
const context = { issueId: "a".repeat(24), criteria: [{ id: "benefit", name: "Benefit" }, { id: "cost", name: "Cost" }],
  alternatives: [{ id: "z", name: "A" }, { id: "a", name: "B" }] };
const contract = { version: 1, canRun: true, showLab: false, status: "disabled",
  base: { version: 1, stageResultId: "stage", executionAttemptId: "attempt", modelId: "model", snapshotHash: "snapshot" },
  criterionIds: ["benefit", "cost"], alternativeIds: ["z", "a"], baseHash: "base", entries: [base] };
const exact = { hash: "changed", weights: [0.8, 0.2], scores: [0.2, 0.8], ranks: [2, 1], ranking: [1, 0], discriminates: true };
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

beforeEach(() => {
  experimentalLabClient.read.mockReset().mockResolvedValue({ success: true, data: contract });
  experimentalLabClient.run.mockReset();
});

describe("Weight Sensitivity", () => {
  it("redistributes only weights and excludes samples outside the selected path", () => {
    expect(previewCriterionWeights([0.6, 0.4], 0, 0.8)).toEqual([0.8, expect.closeTo(0.2)]);
    expect(previewCriterionWeights([1, 0], 0, 0.5)).toBeNull();
    const b = { ...base, weights: [0.6, 0.2, 0.2] };
    const other = { ...exact, weights: [0.8, 0.1, 0.1] };
    const parsed = readSensitivityContract({ ...contract, showLab: true, status: "partial",
      criterionIds: ["benefit", "cost", "third"], entries: [b, other, { ...other, hash: "off", weights: [0.8, 0.2, 0] }] }, context);
    expect(criterionSamples(parsed, 0).map((entry) => entry.hash)).toEqual(["base", "changed"]);
  });

  it("is visible immediately, calculates with debounce when Lab is off, and keeps session points", async () => {
    experimentalLabClient.run.mockResolvedValue({ success: true, data: { status: "ready", entry: exact } });
    render(<CriterionSensitivity context={context} />);
    expect(screen.getByRole("heading", { name: "Weight Sensitivity" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Explore|Close|Open/ })).not.toBeInTheDocument();
    const slider = await screen.findByRole("slider");
    expect(experimentalLabClient.run).not.toHaveBeenCalled();
    const chart = screen.getByTestId("sensitivity-chart");
    expect(chart).toHaveAttribute("data-axis", "linear");
    expect(JSON.parse(chart.dataset.series)[0]).toMatchObject({ showLine: false, data: [{ x: 0.6, y: 0.4 }] });
    fireEvent.click(screen.getByRole("button", { name: "Info" }));
    expect(screen.getByRole("table", { name: "Simulated weights" })).toBeInTheDocument();
    fireEvent.change(slider, { target: { value: "0.8" } });
    await waitFor(() => expect(experimentalLabClient.run).toHaveBeenCalledWith(context.issueId, contract.base, { criterionId: "benefit", weight: 0.8 }));
    expect(await screen.findByRole("table", { name: "Ranking for selected weights" })).toHaveTextContent("0.2");
    const series = JSON.parse(screen.getByTestId("sensitivity-chart").dataset.series);
    expect(series[0].data).toEqual([{ x: 0.6, y: 0.4 }, { x: 0.8, y: 0.2 }]);
    expect(series[0].borderDash).toEqual([6, 4]);
    fireEvent.click(screen.getByRole("button", { name: "Reset to base" }));
    expect(screen.getByRole("table", { name: "Ranking for selected weights" })).toHaveTextContent("0.6");
    fireEvent.change(slider, { target: { value: "0.8" } });
    expect(experimentalLabClient.run).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/segments are visual guides/)).toBeInTheDocument();
  });

  it("uses validated Lab samples without an extra read and supports keyboard lookup", async () => {
    const data = { ...contract, showLab: true, status: "ready", entries: [base, exact] };
    render(<CriterionSensitivity context={context} labData={data} />);
    await screen.findByRole("slider");
    expect(experimentalLabClient.read).not.toHaveBeenCalled();
    expect(experimentalLabClient.run).not.toHaveBeenCalled();
    expect(screen.getByRole("combobox", { name: "Calculated weight" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Calculated scores at selected weight" })).toHaveTextContent("0.8");
    const parsed = readSensitivityContract(data, context);
    const first = buildSensitivitySeries(parsed, [base], 0);
    const second = buildSensitivitySeries(parsed, [exact, base], 0);
    expect(first.map((s) => s.borderColor)).toEqual(second.map((s) => s.borderColor));
  });

  it("ignores an older response after a newer selection", async () => {
    const old = deferred();
    experimentalLabClient.run.mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce({ success: true, data: { status: "ready", entry: exact } });
    render(<CriterionSensitivity context={context} />);
    const slider = await screen.findByRole("slider");
    fireEvent.change(slider, { target: { value: "0.7" } });
    await waitFor(() => expect(experimentalLabClient.run).toHaveBeenCalledTimes(1));
    fireEvent.change(slider, { target: { value: "0.8" } });
    const table = await screen.findByRole("table", { name: "Ranking for selected weights" });
    await act(async () => old.resolve({ success: true, data: { status: "ready", entry: base } }));
    expect(within(table).getByText("0.2")).toBeInTheDocument();
  });

  it("retries pending calculations and reports invalid responses", async () => {
    experimentalLabClient.run.mockResolvedValueOnce({ success: true, data: { status: "pending" } })
      .mockResolvedValueOnce({ success: true, data: { status: "ready", entry: exact } });
    render(<CriterionSensitivity context={context} />);
    const slider = await screen.findByRole("slider");
    act(() => slider.focus());
    fireEvent.change(slider, { target: { value: "0.8" } });
    expect(await screen.findByText("Calculation pending.")).toBeInTheDocument();
    expect(await screen.findByRole("table", { name: "Ranking for selected weights" }, { timeout: 3500 })).toHaveTextContent("0.2");
    experimentalLabClient.run.mockResolvedValue({ success: true, data: { status: "ready", entry: base } });
    fireEvent.change(slider, { target: { value: "0.9" } });
    expect(await screen.findByText("Unable to calculate this weight.")).toBeInTheDocument();
  });

  it("shows an unavailable state when the contract is denied", async () => {
    experimentalLabClient.read.mockResolvedValue({ success: true, data: { ...contract, canRun: false } });
    render(<CriterionSensitivity context={context} />);
    expect(await screen.findByText("Sensitivity is unavailable for this execution.")).toBeInTheDocument();
    expect(experimentalLabClient.run).not.toHaveBeenCalled();
  });
});
