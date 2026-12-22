import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../../../../../src/context/auth/auth.context";
import { FinishedIssueDialogContext } from "../../../../../src/features/finishedIssueDialog/context/finishedIssueDialog.context";
import ResultsAnalysisView from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/ResultsAnalysisView.jsx";
import { ExperimentalLabOption } from "../../../../../src/features/createIssue/summary/components/ExperimentalLabOption.jsx";
import { supportsExperimentalLab } from "../../../../../src/features/createIssue/hooks/useExperimentalLabSelection.js";
import { readEdasEditorContract, readEdasConfirmed } from "../../../../../src/features/finishedIssueDialog/sections/experimentalLab/edasWeightsTransport.js";

const api = vi.hoisted(() => ({ read: vi.fn(), preview: vi.fn(), save: vi.fn() }));
vi.mock("../../../../../src/services/experimentalLab.service.js", () => ({
  edasWeightsClient: api, privateWeightClients: { edas: { ...api, curve: vi.fn().mockResolvedValue(null) } }, experimentalLabClient: {}, vikorStrategyClient: {}, waspasExperimentClient: {},
}));

const oid = c => c.repeat(24);
const capability = { version: 1, contract: "edasNumericWeightsV1" };
const payload = { issue: { id: oid("1"), enableExperimentalLab: true, experimentalLabCapability: capability },
  lifecycle: { active: false, currentStage: "finished" },
  models: { base: { id: oid("2"), technical: { apiModelKey: "edas" } } },
  criteria: { nodes: [{ id: "x", name: "Benefit" }, { id: "y", name: "Cost" }] },
  alternatives: [{ id: "a", name: "A" }, { id: "b", name: "B" }] };
const base = { version: 1, stageResultId: oid("3"), executionAttemptId: oid("4"), modelId: oid("2"), snapshotHash: "a".repeat(64) };
const initial = { base, hash: "b".repeat(64), weights: [{ criterionId: "x", weight: .6 }, { criterionId: "y", weight: .4 }] };
const confirmed = { ...initial, status: "ranked", confirmationToken: "signed",
  ranking: [{ alternativeId: "b", name: "B", score: .9, rank: 1 }, { alternativeId: "a", name: "A", score: .2, rank: 2 }] };
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

function page(account = "owner", data = payload) {
  return <AuthContext.Provider value={{ value: { id: account } }}>
    <FinishedIssueDialogContext.Provider value={{ dialog: { payload: data }, lab: { refreshPayload: vi.fn(), showSnackbarAlert: vi.fn() } }}>
      <ResultsAnalysisView data={{ selected: [] }} selection={{}} reload={{}} navigation={{
        activeView: "experimental-lab", showLab: true, declaredLab: capability.contract, setActiveView: vi.fn(),
      }} />
    </FinishedIssueDialogContext.Provider>
  </AuthContext.Provider>;
}

beforeEach(() => {
  api.read.mockReset().mockResolvedValue({ success: true, data: initial });
  api.preview.mockReset().mockResolvedValue({ success: true, data: confirmed });
  api.save.mockReset().mockResolvedValue({ success: true, data: { scenarioId: oid("5") } });
});

describe("EDAS signed Lab entry", () => {
  it("offers opt-in only for the registered EDAS model", () => {
    expect(supportsExperimentalLab({ apiModelKey: "edas", experimentalLabCapability: capability })).toBe(true);
    expect(supportsExperimentalLab({ apiModelKey: "other", experimentalLabCapability: capability })).toBe(false);
    const change = vi.fn();
    render(<ExperimentalLabOption model={{ apiModelKey: "edas", experimentalLabCapability: capability }} enabled={false} onChange={change} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Enable Experimental Lab" }));
    expect(change).toHaveBeenCalledWith(true);
  });

  it("automatically confirms exact weights and saves through the dedicated route with retry identity", async () => {
    api.save.mockResolvedValueOnce({ success: true, data: { status: "pending" } });
    render(page("expert"));
    await screen.findByRole("textbox", { name: "Scenario name" });
    fireEvent.change(screen.getByRole("textbox", { name: "Scenario name" }), { target: { value: "Private" } });
    const save = screen.getByRole("button", { name: "Save scenario" });
    await waitFor(() => expect(save).toBeEnabled());
    expect(api.preview).toHaveBeenCalledWith(payload.issue.id, base, { criterionId: "x", weight: .6 }, expect.any(AbortSignal));
    fireEvent.click(save);
    await screen.findByText(/Save is pending/);
    fireEvent.click(save);
    await screen.findByText("Scenario saved.");
    expect(api.save.mock.calls[0]).toEqual(api.save.mock.calls[1]);
    expect(api.save.mock.calls[0][1].experimentalLab).toMatchObject({
      base, hash: initial.hash, confirmationToken: "signed", input: { weights: initial.weights },
    });
    expect(screen.getByLabelText("Experimental result ranking")).toBeInTheDocument();
  });

  it("drops late cross-account responses and prevents saving stale or invalid previews", async () => {
    const old = deferred(), next = deferred();
    api.preview.mockReset().mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise);
    const view = render(page("first"));
    await screen.findByRole("textbox", { name: "Scenario name" });
    await waitFor(() => expect(api.preview).toHaveBeenCalledTimes(1));
    view.rerender(page("second"));
    await screen.findByRole("textbox", { name: "Scenario name" });
    fireEvent.change(screen.getByRole("textbox", { name: "Scenario name" }), { target: { value: "New" } });
    await waitFor(() => expect(api.preview).toHaveBeenCalledTimes(2));
    await act(async () => old.resolve({ success: true, data: confirmed }));
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeDisabled();
    await act(async () => next.resolve({ success: false, status: 409, message: "Changed" }));
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeDisabled();
    expect(api.save).not.toHaveBeenCalled();
  });

  it("requires a fresh confirmation after expiry and never saves an undefined calculation", async () => {
    api.preview.mockResolvedValueOnce({ success: false, status: 503, message: "Calculation failed" });
    api.save.mockResolvedValueOnce({ success: false, status: 409, error: { code: "LAB_PREVIEW_STALE" } });
    render(page());
    await screen.findByRole("textbox", { name: "Scenario name" });
    fireEvent.change(screen.getByRole("textbox", { name: "Scenario name" }), { target: { value: "Private" } });
    const save = screen.getByRole("button", { name: "Save scenario" });
    await screen.findByText("Calculation failed");
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    await waitFor(() => expect(api.preview).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    await screen.findByText("Scenario saved.");
    expect(api.save.mock.calls[0][1].experimentalLab.requestId).not.toBe(api.save.mock.calls[1][1].experimentalLab.requestId);
  });

  it("does no Lab work when off or mismatched and rejects malformed evidence", async () => {
    const view = render(page("owner", { ...payload, issue: { ...payload.issue, enableExperimentalLab: false } }));
    expect(api.read).not.toHaveBeenCalled();
    view.rerender(page("owner", { ...payload, models: { base: { ...payload.models.base, technical: { apiModelKey: "other" } } } }));
    expect(api.read).not.toHaveBeenCalled();
    expect(readEdasEditorContract({ ...initial, base: { ...base, modelId: oid("9") } }, payload)).toBeNull();
    const contract = readEdasEditorContract(initial, payload);
    expect(readEdasConfirmed({ success: true, data: { ...confirmed, confirmationToken: "" } }, contract,
      { criterionId: "x", weight: .6 }).status).toBe("error");
    expect(readEdasConfirmed({ success: true, data: { ...confirmed, ranking: [confirmed.ranking[0], confirmed.ranking[0]] } }, contract,
      { criterionId: "x", weight: .6 }).status).toBe("error");
  });
});
