import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CriterionSensitivity from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/CriterionSensitivity.jsx";
import { criterionSamples, previewCriterionWeights, readSensitivityContract } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/sensitivityWeights.js";
import { experimentalLabClient } from "../../../../../src/services/experimentalLab.service.js";

vi.mock("../../../../../src/services/experimentalLab.service.js", () => ({
  experimentalLabClient: { read: vi.fn(), run: vi.fn() },
}));
vi.mock("../../../../../src/components/analyticalGraphs", () => ({
  AnalyticalGraph: ({ visualization }) => <div data-testid="sample-chart">{visualization.title}</div>,
}));

// The base values follow the H1 benefit/cost fixture in test_topsis_h1.py.
const base = { hash: "base", weights: [0.6, 0.4], scores: [0.4, 0.6], ranks: [2, 1], ranking: [1, 0], discriminates: true };
const context = { issueId: "a".repeat(24), criteria: [{ id: "benefit", name: "Benefit" }, { id: "cost", name: "Cost" }],
  alternatives: [{ id: "z", name: "A" }, { id: "a", name: "B" }] };
const contract = { version: 1, canRun: true, showLab: false, status: "disabled",
  base: { version: 1, stageResultId: "stage", executionAttemptId: "attempt", modelId: "model", snapshotHash: "snapshot" },
  criterionIds: ["benefit", "cost"], alternativeIds: ["z", "a"], baseHash: "base", entries: [base] };
const exact = { hash: "changed", weights: [0.8, 0.2], scores: [0.2, 0.8], ranks: [2, 1], ranking: [1, 0], discriminates: true };

beforeEach(() => {
  vi.clearAllMocks();
  experimentalLabClient.read.mockResolvedValue({ success: true, data: contract });
});

describe("criterion weight sensitivity", () => {
  it("redistributes only weights and rejects unavailable redistribution", () => {
    expect(previewCriterionWeights([0.6, 0.4], 0, 0.8)).toEqual([0.8, expect.closeTo(0.2)]);
    expect(previewCriterionWeights([1, 0], 0, 0.5)).toBeNull();
    expect(previewCriterionWeights([0.3, 0.2, 0.5], 0, 0.65)).toEqual([0.65, expect.closeTo(0.1), expect.closeTo(0.25)]);
  });

  it("uses only declared samples on the selected proportional path", () => {
    const other = { ...exact, weights: [0.8, 0.1, 0.1], scores: [0.4, 0.6] };
    const b = { ...base, weights: [0.6, 0.2, 0.2] };
    const parsed = readSensitivityContract({ ...contract, showLab: true, status: "partial",
      criterionIds: ["benefit", "cost", "third"], entries: [b, other, { ...other, hash: "off", weights: [0.8, 0.2, 0] }] }, context);
    expect(criterionSamples(parsed, 0).map((entry) => entry.hash)).toEqual(["base", "changed"]);
    expect(readSensitivityContract({ ...contract, canRun: false }, context)).toBeNull();
  });

  it("loads on opening, runs only on interaction and resets without a request", async () => {
    experimentalLabClient.run.mockResolvedValue({ success: true, data: { status: "ready", entry: exact } });
    render(<CriterionSensitivity context={context} />);
    expect(experimentalLabClient.read).not.toHaveBeenCalled();
    const trigger = screen.getByRole("button", { name: "Explore weight sensitivity" });
    fireEvent.click(trigger);
    const slider = await screen.findByRole("slider");
    expect(screen.queryByRole("table", { name: "Simulated weights" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Info" }));
    expect(screen.getByText(/remaining weights are redistributed/)).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Simulated weights" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Info" }));
    expect(screen.queryByText(/remaining weights are redistributed/)).not.toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Simulated weights" })).not.toBeInTheDocument();
    expect(experimentalLabClient.run).not.toHaveBeenCalled();
    fireEvent.change(slider, { target: { value: "0.8" } });
    await waitFor(() => expect(experimentalLabClient.run).toHaveBeenCalledWith(context.issueId, contract.base, { criterionId: "benefit", weight: 0.8 }));
    expect(await within(screen.getByRole("table", { name: "Ranking for selected weights" })).findByText("0.2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reset to base" }));
    expect(within(screen.getByRole("table", { name: "Ranking for selected weights" })).getByText("0.6")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close sensitivity" }));
    expect(trigger).toHaveFocus();
  });

  it("ignores an older response after a newer selection", async () => {
    let finish;
    experimentalLabClient.run.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValueOnce({ success: true, data: { status: "ready", entry: exact } });
    render(<CriterionSensitivity context={context} />);
    fireEvent.click(screen.getByRole("button", { name: "Explore weight sensitivity" }));
    const slider = await screen.findByRole("slider");
    fireEvent.change(slider, { target: { value: "0.7" } });
    await waitFor(() => expect(experimentalLabClient.run).toHaveBeenCalledTimes(1));
    fireEvent.change(slider, { target: { value: "0.8" } });
    const table = await screen.findByRole("table", { name: "Ranking for selected weights" });
    await within(table).findByText("0.2");
    await act(async () => finish({ success: true, data: { status: "ready", entry: base } }));
    expect(within(screen.getByRole("table", { name: "Ranking for selected weights" })).getByText("0.2")).toBeInTheDocument();
  });

  it("retries a pending result and exposes a keyboard-operable control", async () => {
    experimentalLabClient.run.mockResolvedValueOnce({ success: true, data: { status: "pending", hash: "changed" } })
      .mockResolvedValueOnce({ success: true, data: { status: "ready", entry: exact } });
    render(<CriterionSensitivity context={context} />);
    fireEvent.click(screen.getByRole("button", { name: "Explore weight sensitivity" }));
    const slider = await screen.findByRole("slider");
    act(() => slider.focus());
    expect(slider).toHaveFocus();
    act(() => { fireEvent.keyDown(slider, { key: "ArrowRight" }); });
    expect(await screen.findByText("Calculation pending.")).toBeInTheDocument();
    const table = await screen.findByRole("table", { name: "Ranking for selected weights" }, { timeout: 3500 });
    expect(within(table).getByText("0.2")).toBeInTheDocument();
    expect(experimentalLabClient.run).toHaveBeenCalledTimes(2);
  });

  it("shows an unavailable state without running when the contract is denied", async () => {
    experimentalLabClient.read.mockResolvedValue({ success: true, data: { ...contract, canRun: false } });
    render(<CriterionSensitivity context={context} />);
    fireEvent.click(screen.getByRole("button", { name: "Explore weight sensitivity" }));
    expect(await screen.findByText("Sensitivity is unavailable for this execution.")).toBeInTheDocument();
    expect(experimentalLabClient.run).not.toHaveBeenCalled();
  });
});
