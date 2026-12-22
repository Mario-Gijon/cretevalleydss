import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";

const mocks = vi.hoisted(() => ({ preview: vi.fn(), run: vi.fn(), read: vi.fn(), save: vi.fn() }));
vi.mock("../../../../../src/services/experimentalLab.service.js", () => ({ experimentalLabClient: { read: mocks.read, run: mocks.run, preview: mocks.preview } }));
vi.mock("../../../../../src/services/issue.service.js", () => ({ createIssueScenario: mocks.save }));
vi.mock("../../../../../src/context/auth/auth.context", async (importOriginal) => ({
  ...await importOriginal(), useAuthContext: () => ({ value: { id: "owner" } }),
}));
import { LabEditor } from "../../../../../src/features/finishedIssueDialog/sections/experimentalLab/ExperimentalLabSection.jsx";
import { parseLabWeights } from "../../../../../src/features/finishedIssueDialog/sections/experimentalLab/labWeights.js";
import { useExperimentalLabAvailability } from "../../../../../src/features/finishedIssueDialog/hooks/useExperimentalLabAvailability.js";
import { AuthContext } from "../../../../../src/context/auth/auth.context";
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
const renderEditor = () => render(<LabEditor issue={issue} data={data} refreshPayload={vi.fn()} showSnackbarAlert={vi.fn()} onReload={vi.fn()} />);
const previewResponse = (entry, input) => ({ success: true, data: { status: "ready", base, input, hash: entry.hash, entry, confirmationToken: "signed-confirmation" } });
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

beforeEach(() => { mocks.preview.mockReset().mockImplementation(async (_id, _base, input) => previewResponse(entry, input)); mocks.run.mockReset(); mocks.read.mockReset(); mocks.save.mockReset(); });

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

  it("clears cached Lab data on account changes and ignores late responses", async () => {
    const first = deferred(), second = deferred();
    mocks.read.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    function Probe() {
      const state = useExperimentalLabAvailability({ issueId: issue.id, issue, open: true });
      return <div>{state.data?.marker ?? "empty"}</div>;
    }
    const page = (id) => <AuthContext.Provider value={{ value: { id } }}><Probe /></AuthContext.Provider>;
    const { rerender } = render(page("first"));
    await act(async () => first.resolve({ success: true, data: { ...data, marker: "first" } }));
    expect(screen.getByText("first")).toBeInTheDocument();
    rerender(page("second"));
    expect(screen.getByText("empty")).toBeInTheDocument();
    await act(async () => second.resolve({ success: true, data: { ...data, marker: "second" } }));
    expect(screen.getByText("second")).toBeInTheDocument();
  });

  it("does not read the Lab without opt-in and allows an authorized participant to save", () => {
    renderHook(() => useExperimentalLabAvailability({ issueId: issue.id,
      issue: { ...issue, enableExperimentalLab: false }, open: true }));
    expect(mocks.read).not.toHaveBeenCalled();
    render(<LabEditor issue={{ ...issue, owner: { id: "someone-else" } }} data={data} />);
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeInTheDocument();
  });

  it("requires a signed preview and discards a late confirmation after an account switch", async () => {
    const first = deferred(), second = deferred();
    mocks.preview.mockReset().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const page = id => <AuthContext.Provider value={{ value: { id } }}>
      <LabEditor issue={issue} data={data} refreshPayload={vi.fn()} showSnackbarAlert={vi.fn()} />
    </AuthContext.Provider>;
    const { rerender } = render(page("first"));
    fireEvent.change(screen.getByRole("textbox", { name: "Scenario name" }), { target: { value: "Copy" } });
    await waitFor(() => expect(mocks.preview).toHaveBeenCalledTimes(1));
    rerender(page("second"));
    await waitFor(() => expect(mocks.preview).toHaveBeenCalledTimes(2));
    await act(async () => first.resolve(previewResponse(entry, mocks.preview.mock.calls[0][2])));
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeDisabled();
    await act(async () => second.resolve({ success: true, data: {
      status: "ready", base, input: mocks.preview.mock.calls[1][2], hash: entry.hash, entry,
    } }));
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeDisabled();
  });

  it("starts the Lab panel with inputs and exposes the result and save sections", () => {
    renderEditor();
    expect(screen.getByRole("region", { name: "Inputs" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Inputs" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Experimental Result" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Save as a scenario" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Experimental Lab" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Explore exact TOPSIS results/)).not.toBeInTheDocument();
  });

  it("automatically coalesces edits, ignores stale results and keeps the previous ranking", async () => {
    const first = deferred();
    mocks.preview.mockReturnValueOnce(first.promise)
      .mockImplementationOnce((_id, _base, input) => Promise.resolve(previewResponse({ ...entry, hash: "new", weights: [.7, .3] }, input)));
    renderEditor();
    expect(screen.queryByRole("button", { name: "Run" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("spinbutton", { name: /Weight/ }), { target: { value: ".65" } });
    await waitFor(() => expect(mocks.preview).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByRole("spinbutton", { name: /Weight/ }), { target: { value: ".7" } });
    expect(screen.getByText(/Previous confirmed ranking/)).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Scenario name" }), { target: { value: "New" } });
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeDisabled();
    expect(mocks.preview.mock.calls[0][3].aborted).toBe(true);
    await act(async () => first.resolve({ success: true, data: { status: "ready", entry: { ...entry, weights: [.65, .35] } } }));
    await waitFor(() => expect(mocks.preview).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save scenario" })).toBeEnabled());
    expect(mocks.preview.mock.calls[1][2]).toEqual({ criterionId: "x", weight: .7 });
    fireEvent.click(screen.getByRole("button", { name: "Reset to base" }));
    expect(screen.getByRole("spinbutton", { name: /Weight/ })).toHaveValue(.6);
    expect(mocks.preview).toHaveBeenCalledTimes(2);
  });

  it("validates full vectors without normalization and saves only the confirmed hash and vector", async () => {
    expect(parseLabWeights([".123456789", ".876543211"])).toEqual([.123456789, .876543211]);
    expect(parseLabWeights([".6", ".40000001"])).toBeNull();
    mocks.preview.mockImplementation((_id, _base, input) => Promise.resolve(previewResponse({ ...entry, hash: "new", weights: [.7, .3] }, input)));
    mocks.save.mockResolvedValueOnce({ success: true, data: { status: "pending" } })
      .mockResolvedValueOnce({ success: true, data: { status: "ready", scenarioId: "saved" } });
    renderEditor();
    fireEvent.click(screen.getByRole("button", { name: "Full vector" }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "Cost" }), { target: { value: ".7" } });
    expect(screen.getByText(/A full vector must sum to 1/)).toBeInTheDocument();
    expect(mocks.preview).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("spinbutton", { name: "Quality" }), { target: { value: ".3" } });
    await waitFor(() => expect(mocks.preview).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByRole("textbox", { name: "Scenario name" }), { target: { value: "Generation focus" } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Save scenario" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Save scenario" }));
    await screen.findByText(/Save is pending/);
    fireEvent.click(screen.getByRole("button", { name: "Save scenario" }));
    await screen.findByText("Scenario saved.");
    expect(mocks.save.mock.calls[0][0]).toEqual(mocks.save.mock.calls[1][0]);
    expect(mocks.save.mock.calls[0][0].experimentalLab).toEqual({ version: 1, base, hash: "new", confirmationToken: "signed-confirmation", requestId: expect.any(String),
      input: { weights: [{ criterionId: "x", weight: .7 }, { criterionId: "y", weight: .3 }] } });
  });

  it("shows a rounded invalid sum explicitly and retains precision on blur", () => {
    renderEditor();
    fireEvent.click(screen.getByRole("button", { name: "Full vector" }));
    const cost = screen.getByRole("spinbutton", { name: "Cost" });
    fireEvent.focus(cost);
    fireEvent.change(cost, { target: { value: ".60000001" } });
    fireEvent.blur(cost);
    expect(cost).toHaveValue(.6);
    expect(screen.getByText(/displayed sum rounds to 1/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeDisabled();
    fireEvent.focus(cost);
    expect(cost).toHaveValue(.60000001);
  });

  it("disables saving and sends no confirmation while a pointer is held", async () => {
    mocks.preview.mockImplementation(async (_id, _base, input) =>
      previewResponse({ ...entry, hash: "held", weights: [input.weight, 1 - input.weight] }, input));
    renderEditor();
    fireEvent.change(screen.getByRole("textbox", { name: "Scenario name" }), { target: { value: "Held" } });
    const save = screen.getByRole("button", { name: "Save scenario" });
    await waitFor(() => expect(save).toBeEnabled());
    mocks.preview.mockClear();
    fireEvent(screen.getByRole("slider", { name: "Criterion weight" }).closest(".MuiSlider-root"), new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByRole("spinbutton", { name: /Weight/ }), { target: { value: ".7" } });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)); });
    expect(mocks.preview).not.toHaveBeenCalled();
    expect(save).toBeDisabled();
    fireEvent(window, new MouseEvent("pointerup", { bubbles: true, button: 0 }));
    await waitFor(() => expect(mocks.preview).toHaveBeenCalledOnce());
    await waitFor(() => expect(save).toBeEnabled());
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it.each([390, 1760])("keeps the slider keyboard accessible at %i px", async (width) => {
    const original = Object.getOwnPropertyDescriptor(window, "innerWidth");
    Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
    mocks.preview.mockImplementation(async (_id, _base, input) =>
      previewResponse({ ...entry, hash: "end", weights: [input.weight, 1 - input.weight] }, input));
    try {
      const user = userEvent.setup();
      renderEditor();
      const slider = screen.getByRole("slider", { name: "Criterion weight" });
      slider.focus();
      await user.keyboard("{End}");
      expect(slider).toHaveAttribute("aria-valuenow", "1");
      await waitFor(() => expect(mocks.preview).toHaveBeenCalledOnce());
      expect(mocks.preview.mock.calls[0][2]).toEqual({ criterionId: "x", weight: 1 });
      expect(mocks.save).not.toHaveBeenCalled();
    } finally {
      if (original) Object.defineProperty(window, "innerWidth", original);
    }
  });

  it("retains tied ranks and a fixed score scale", () => {
    const tied = { ...entry, scores: [.4, .4], ranks: [1, 1], ranking: [1, 0], discriminates: false };
    render(<LabEditor issue={issue} data={{ ...data, entries: [tied] }} />);
    const table = screen.getByRole("table", { name: "Experimental result ranking" });
    const rows = table.querySelectorAll('[role="row"]');
    expect(rows[1].querySelector('[role="cell"]')).toHaveTextContent("1");
    expect(rows[2].querySelector('[role="cell"]')).toHaveTextContent("1");
    expect(screen.getByLabelText("C scale from 0 to 1")).toBeInTheDocument();
    expect(screen.getByText(/do not distinguish/)).toBeInTheDocument();
  });

  it("requires a fresh result after failure and supports retry", async () => {
    mocks.preview.mockResolvedValueOnce({ success: false, status: 503, message: "Unavailable" })
      .mockImplementationOnce((_id, _base, input) => Promise.resolve(previewResponse({ ...entry, hash: "new", weights: [.8, .2] }, input)));
    renderEditor();
    fireEvent.change(screen.getByRole("spinbutton", { name: /Weight/ }), { target: { value: ".8" } });
    await screen.findByText("Unavailable");
    expect(screen.getByText(/Previous confirmed ranking/)).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Scenario name" }), { target: { value: "Retry" } });
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save scenario" })).toBeEnabled());
  });

  it("requires a new request only after an expired save is acknowledged", async () => {
    mocks.save.mockResolvedValueOnce({ success: false, error: { code: "LAB_SCENARIO_RESTART" }, message: "Save expired" })
      .mockResolvedValueOnce({ success: true, data: { status: "ready", scenarioId: "saved" } });
    renderEditor();
    fireEvent.change(screen.getByRole("textbox", { name: "Scenario name" }), { target: { value: "Base copy" } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Save scenario" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Save scenario" }));
    await screen.findByText("Save expired");
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Start a new save request" }));
    fireEvent.click(screen.getByRole("button", { name: "Save scenario" }));
    await screen.findByText("Scenario saved.");
    expect(mocks.save.mock.calls[0][0].experimentalLab.requestId).not.toBe(mocks.save.mock.calls[1][0].experimentalLab.requestId);
  });
});
