import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ run: vi.fn(), read: vi.fn(), save: vi.fn() }));
vi.mock("../../../../../src/services/experimentalLab.service.js", () => ({ experimentalLabClient: { read: mocks.read, run: mocks.run } }));
vi.mock("../../../../../src/services/issue.service.js", () => ({ createIssueScenario: mocks.save }));
vi.mock("../../../../../src/context/auth/auth.context", () => ({ useAuthContext: () => ({ value: { id: "owner" } }) }));
import { LabEditor } from "../../../../../src/features/finishedIssueDialog/sections/experimentalLab/ExperimentalLabSection.jsx";
import { parseLabWeights } from "../../../../../src/features/finishedIssueDialog/sections/experimentalLab/labWeights.js";
import { useExperimentalLabAvailability } from "../../../../../src/features/finishedIssueDialog/hooks/useExperimentalLabAvailability.js";
import { useFinishedIssueNavigation } from "../../../../../src/features/finishedIssueDialog/hooks/useFinishedIssueNavigation.js";
import ResultsAnalysisNavigation from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/ResultsAnalysisNavigation.jsx";

const base = { version: 1, stageResultId: "stage", executionAttemptId: "attempt", modelId: "model", snapshotHash: "snapshot" };
const entry = { hash: "base-hash", weights: [.6, .4], scores: [.8, .2], ranking: [0, 1], ranks: [1, 2], discriminates: true };
const data = { version: 1, base, status: "ready", showLab: true, canRun: true, baseHash: entry.hash,
  criterionIds: ["x", "y"], alternativeIds: ["a", "b"], entries: [entry],
  criterionNames: [{ id: "x", name: "Cost" }, { id: "y", name: "Quality" }],
  alternativeNames: [{ id: "a", name: "A" }, { id: "b", name: "B" }] };
const issue = { id: "1".repeat(24), owner: { id: "owner" }, enableExperimentalLab: true,
  experimentalLabCapability: { version: 1, contract: "topsisNumericWeightsV1" } };
const renderEditor = () => render(<LabEditor issue={issue} data={data} refreshPayload={vi.fn()} showSnackbarAlert={vi.fn()} onViewBase={vi.fn()} onReload={vi.fn()} />);
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

beforeEach(() => { mocks.run.mockReset(); mocks.read.mockReset(); mocks.save.mockReset(); });

describe("Experimental Lab in Analysis", () => {
  it("only exposes the sibling tab when allowed and resets navigation when removed", () => {
    const { result, rerender } = renderHook(({ showLab }) => useFinishedIssueNavigation({ payload: {}, showLab }), { initialProps: { showLab: false } });
    act(() => result.current.setActiveResultsAnalysisView("experimental-lab"));
    expect(result.current.activeResultsAnalysisView).toBe("visualizations");
    rerender({ showLab: true });
    act(() => result.current.setActiveResultsAnalysisView("experimental-lab"));
    expect(result.current.activeResultsAnalysisView).toBe("experimental-lab");
    expect(result.current.availableTabs).not.toContain("experimental-lab");
    rerender({ showLab: false });
    expect(result.current.activeResultsAnalysisView).toBe("visualizations");
    const { rerender: renderNav } = render(<ResultsAnalysisNavigation activeView="visualizations" onChange={vi.fn()} />);
    expect(screen.queryByRole("tab", { name: "Experimental Lab" })).not.toBeInTheDocument();
    renderNav(<ResultsAnalysisNavigation activeView="experimental-lab" onChange={vi.fn()} showLab />);
    expect(screen.getByRole("tab", { name: "Experimental Lab" })).toHaveAttribute("aria-selected", "true");
  });

  it("ignores an old availability response and handles a failed read", async () => {
    const old = deferred();
    mocks.read.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ success: false, message: "Unavailable" });
    const { result, rerender } = renderHook(({ id }) => useExperimentalLabAvailability({
      issueId: id, issue: { ...issue, id }, open: true,
    }), { initialProps: { id: issue.id } });
    rerender({ id: "2".repeat(24) });
    await waitFor(() => expect(result.current.status).toBe("error"));
    await act(async () => old.resolve({ success: true, data }));
    expect(result.current.show).toBe(false);
  });

  it("does not read the lab without opt-in and hides saving from non-owners", () => {
    renderHook(() => useExperimentalLabAvailability({ issueId: issue.id,
      issue: { ...issue, enableExperimentalLab: false }, open: true }));
    expect(mocks.read).not.toHaveBeenCalled();
    render(<LabEditor issue={{ ...issue, owner: { id: "someone-else" } }} data={data} />);
    expect(screen.queryByRole("button", { name: "Save scenario" })).not.toBeInTheDocument();
  });

  it("does not compute while editing, ignores stale results, and handles pending", async () => {
    const first = deferred();
    mocks.run.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ success: true, data: { status: "pending" } });
    renderEditor();
    const weight = screen.getByRole("spinbutton", { name: /Weight/ });
    fireEvent.change(weight, { target: { value: "0.63123456789" } });
    expect(mocks.run).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(mocks.run).toHaveBeenCalledWith(issue.id, base, { criterionId: "x", weight: .63123456789 });
    fireEvent.change(weight, { target: { value: "0.67" } });
    await act(async () => first.resolve({ success: true, data: { status: "ready", entry } }));
    expect(screen.queryByRole("table", { name: "Experimental result ranking" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByText(/Calculation is pending/);
    fireEvent.click(screen.getByRole("button", { name: "Reset to base" }));
    expect(screen.getByRole("table", { name: "Experimental result ranking" })).toBeInTheDocument();
    expect(weight.value).toBe("0.6");
  });

  it("validates full vectors and sends only the official result token and weights when saving", async () => {
    expect(parseLabWeights([".123456789", ".876543211"])).toEqual([.123456789, .876543211]);
    expect(parseLabWeights([".6", ".5"])).toBeNull();
    mocks.run.mockResolvedValue({ success: true, data: { status: "ready", entry: { ...entry, hash: "new", weights: [.7, .3] } } });
    mocks.save.mockResolvedValueOnce({ success: true, data: { status: "pending" } })
      .mockResolvedValueOnce({ success: true, data: { status: "ready", scenarioId: "saved" } });
    renderEditor();
    fireEvent.click(screen.getByRole("button", { name: "Full vector" }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "Cost" }), { target: { value: ".7" } });
    expect(screen.getByRole("button", { name: "Run" })).toBeDisabled();
    fireEvent.change(screen.getByRole("spinbutton", { name: "Quality" }), { target: { value: ".3" } });
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByRole("table", { name: "Experimental result ranking" });
    fireEvent.change(screen.getByRole("textbox", { name: "Scenario name" }), { target: { value: "Generation focus" } });
    fireEvent.click(screen.getByRole("button", { name: "Save scenario" }));
    await screen.findByText(/Save is pending/);
    fireEvent.click(screen.getByRole("button", { name: "Save scenario" }));
    await screen.findByText("Scenario saved.");
    const a = mocks.save.mock.calls[0][0], b = mocks.save.mock.calls[1][0];
    expect(a).toEqual(b);
    expect(a.experimentalLab).toEqual({ version: 1, base, hash: "new", requestId: expect.any(String),
      input: { weights: [{ criterionId: "x", weight: .7 }, { criterionId: "y", weight: .3 }] } });
    expect(JSON.stringify(a)).not.toContain("scores");
  });

  it("keeps full-vector sliders and exact fields synchronized without renormalizing", () => {
    renderEditor();
    fireEvent.click(screen.getByRole("button", { name: "Full vector" }));
    const cost = screen.getByRole("spinbutton", { name: "Cost" });
    const quality = screen.getByRole("spinbutton", { name: "Quality" });
    fireEvent.change(screen.getByRole("slider", { name: "Cost weight" }), { target: { value: "0.7" } });
    expect(cost.value).toBe("0.7");
    expect(quality.value).toBe("0.4");
    expect(screen.getByRole("button", { name: "Run" })).toBeDisabled();
    expect(screen.getByRole("table", { name: "Current weight configuration" })).toHaveTextContent("1.1");
    fireEvent.change(quality, { target: { value: "0.3123456789" } });
    expect(cost.value).toBe("0.7");
    fireEvent.change(quality, { target: { value: "0.3" } });
    expect(screen.getByRole("button", { name: "Run" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Reset to base" }));
    expect(cost.value).toBe("0.6");
    expect(quality.value).toBe("0.4");
    expect(screen.queryByText(/Result hash/)).not.toBeInTheDocument();
    expect(mocks.run).not.toHaveBeenCalled();
  });

  it("shows explicit tied positions and fixed C bars in a single result", () => {
    const tied = { ...entry, scores: [.4, .4], ranks: [1, 1], ranking: [1, 0], discriminates: false };
    render(<LabEditor issue={issue} data={{ ...data, entries: [tied] }} />);
    const table = screen.getByRole("table", { name: "Experimental result ranking" });
    expect(table).toHaveTextContent("0.4");
    expect(table.querySelectorAll('[role="row"]')).toHaveLength(3);
    const rows = table.querySelectorAll('[role="row"]');
    expect(rows[1].querySelector('[role="cell"]')).toHaveTextContent("1");
    expect(rows[2].querySelector('[role="cell"]')).toHaveTextContent("1");
    expect(screen.getByLabelText("C scale from 0 to 1")).toBeInTheDocument();
    expect(screen.getByText(/Bars use the fixed C scale/)).toBeInTheDocument();
  });

  it("shows a calculation error without saving an old result", async () => {
    mocks.run.mockResolvedValue({ success: false, status: 409, message: "Base changed" });
    renderEditor();
    fireEvent.change(screen.getByRole("spinbutton", { name: /Weight/ }), { target: { value: ".8" } });
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByText("Base changed");
    expect(screen.queryByRole("table", { name: "Experimental result ranking" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeDisabled();
  });

  it("starts a new request only after an expired save is acknowledged", async () => {
    mocks.save.mockResolvedValueOnce({ success: false, error: { code: "LAB_SCENARIO_RESTART" }, message: "Save expired" })
      .mockResolvedValueOnce({ success: true, data: { status: "ready", scenarioId: "saved" } });
    renderEditor();
    fireEvent.change(screen.getByRole("textbox", { name: "Scenario name" }), { target: { value: "Base copy" } });
    fireEvent.click(screen.getByRole("button", { name: "Save scenario" }));
    await screen.findByText("Save expired");
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Start a new save request" }));
    fireEvent.click(screen.getByRole("button", { name: "Save scenario" }));
    await screen.findByText("Scenario saved.");
    expect(mocks.save.mock.calls[0][0].experimentalLab.requestId).not.toBe(mocks.save.mock.calls[1][0].experimentalLab.requestId);
  });
});
