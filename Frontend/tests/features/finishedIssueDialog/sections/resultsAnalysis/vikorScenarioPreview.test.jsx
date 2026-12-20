import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../../../../../src/context/auth/auth.context";
import { FinishedIssueDialogContext } from "../../../../../src/features/finishedIssueDialog/context/finishedIssueDialog.context";
import VikorSensitivityPanel from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/VikorSensitivityPanel.jsx";
import VikorScenarioPreview from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/VikorScenarioPreview.jsx";

const api = vi.hoisted(() => ({ read: vi.fn(), preview: vi.fn(), save: vi.fn() }));
vi.mock("../../../../../src/services/experimentalLab.service.js", () => ({ vikorStrategyClient: api }));
vi.mock("react-chartjs-2", () => ({ Line: () => <div data-testid="vikor-chart" /> }));
const base = { version: 1, stageResultId: "stage", executionAttemptId: "attempt", modelId: "model", snapshotHash: "b".repeat(64) };
const preview = (v) => ({ success: true, data: { base, v, hash: "a".repeat(64), previewToken: `signed-${v}`,
  ranking: [{ id: "a", name: "Alpha", rank: 1, q: .12345678901234567 },
    { id: "b", name: "Beta", rank: 2, q: .8765432109876543 }],
  vikorRanking: { version: 1, status: "ranked" }, solution: ["a"] } });
const props = () => ({ issueId: "issue", attemptId: "attempt", v: .75, valid: true,
  refreshPayload: vi.fn().mockResolvedValue(null), showSnackbarAlert: vi.fn() });

beforeEach(() => {
  vi.resetAllMocks();
  api.read.mockResolvedValue({ success: true, data: { base, v: .5 } });
  api.preview.mockImplementation(async (_id, _base, v) => preview(v));
});

describe("VIKOR scenario preview", () => {
  it("saves only a confirmed current preview and refreshes comparison data", async () => {
    const p = props();
    api.save.mockResolvedValue({ success: true, data: { status: "ready", scenarioId: "saved" } });
    render(<VikorScenarioPreview {...p} />);
    fireEvent.change(screen.getByLabelText("Scenario name"), { target: { value: "  Strategy  " } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: " Notes " } });
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeDisabled();
    await screen.findByRole("table", { name: "Confirmed VIKOR ranking" });
    expect(screen.getByLabelText("Q 0.12345678901234566")).toHaveTextContent("0.12345679");
    fireEvent.click(screen.getByRole("button", { name: "Save scenario" }));
    await screen.findByText("Scenario saved.");
    expect(api.save).toHaveBeenCalledOnce();
    expect(api.save.mock.calls[0][1]).toMatchObject({ targetModelId: "model", scenarioName: "Strategy",
      scenarioDescription: "Notes", experimentalLab: { version: 2, base, input: { v: .75 },
        hash: "a".repeat(64), previewToken: "signed-0.75", requestId: expect.any(String) } });
    expect(api.save.mock.calls[0][1].experimentalLab).not.toHaveProperty("scores");
    expect(p.refreshPayload).toHaveBeenCalledOnce();
  });

  it("ignores an obsolete response and prevents saving invalid or stale values", async () => {
    let release;
    api.preview.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }))
      .mockResolvedValueOnce({ success: false, status: 409, message: "Snapshot changed" })
      .mockResolvedValue(preview(.5));
    const p = props(), { rerender } = render(<VikorScenarioPreview {...p} />);
    fireEvent.change(screen.getByLabelText("Scenario name"), { target: { value: "Name" } });
    await waitFor(() => expect(api.preview).toHaveBeenCalledTimes(1));
    rerender(<VikorScenarioPreview {...p} v={.5} />);
    await screen.findByText("Snapshot changed");
    release(preview(.75));
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    await screen.findByRole("table", { name: "Confirmed VIKOR ranking" });
    rerender(<VikorScenarioPreview {...p} v={.5} valid={false} />);
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeDisabled();
    expect(api.save).not.toHaveBeenCalled();
  });

  it("reuses the request ID for pending and uncertain saves", async () => {
    api.save.mockResolvedValueOnce({ success: true, data: { status: "pending" } })
      .mockResolvedValueOnce({ success: false, status: 503 })
      .mockResolvedValueOnce({ success: true, data: { status: "ready", scenarioId: "saved" } });
    render(<VikorScenarioPreview {...props()} />);
    fireEvent.change(screen.getByLabelText("Scenario name"), { target: { value: "Name" } });
    await screen.findByRole("table", { name: "Confirmed VIKOR ranking" });
    const button = screen.getByRole("button", { name: "Save scenario" });
    fireEvent.click(button);
    await screen.findByText(/Save is pending/);
    fireEvent.click(button);
    await screen.findByText(/could not be saved/);
    fireEvent.click(button);
    await screen.findByText("Scenario saved.");
    expect(api.save).toHaveBeenCalledTimes(3);
    const ids = api.save.mock.calls.map(([, body]) => body.experimentalLab.requestId);
    expect(new Set(ids).size).toBe(1);
  });

  it("requires a fresh preview and request after a failed save", async () => {
    api.save.mockResolvedValueOnce({ success: false, error: { code: "LAB_SCENARIO_RESTART" } })
      .mockResolvedValueOnce({ success: true, data: { status: "ready", scenarioId: "saved" } });
    render(<VikorScenarioPreview {...props()} />);
    fireEvent.change(screen.getByLabelText("Scenario name"), { target: { value: "Name" } });
    await screen.findByRole("table", { name: "Confirmed VIKOR ranking" });
    fireEvent.click(screen.getByRole("button", { name: "Save scenario" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start a new save request" }));
    await waitFor(() => expect(api.preview).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save scenario" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Save scenario" }));
    await screen.findByText("Scenario saved.");
    expect(api.save.mock.calls[0][1].experimentalLab.requestId)
      .not.toBe(api.save.mock.calls[1][1].experimentalLab.requestId);
  });

  it("refuses a preview for another official attempt", async () => {
    api.read.mockResolvedValue({ success: true, data: { base: { ...base, executionAttemptId: "other" } } });
    render(<VikorScenarioPreview {...props()} />);
    await screen.findByText(/snapshot could not be loaded|snapshot could not be confirmed/);
    expect(api.preview).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeDisabled();
  });
});

describe("VIKOR Lab opt-in", () => {
  const execution = { key: "base", modelApiKey: "vikor", sourcePhase: 0,
    stageAnalyses: { alternativeEvaluation: { apiModelKey: "vikor", analysis: { facts: {
      available: true, sourcePhase: 0, attemptId: "attempt", v: .75, compromise: { status: "verified" },
      items: [{ id: "a", name: "Alpha", s: 0, r: 1, q: .25 },
        { id: "b", name: "Beta", s: 1, r: 0, q: .75 }],
    } } } } };
  const page = (account) => <AuthContext.Provider value={{ value: { id: account } }}>
    <FinishedIssueDialogContext.Provider value={{ dialog: { payload: { issue: { id: "issue", owner: { id: "owner" } } } },
      lab: { refreshPayload: vi.fn(), showSnackbarAlert: vi.fn() } }}>
      <VikorSensitivityPanel execution={execution} />
    </FinishedIssueDialogContext.Provider>
  </AuthContext.Provider>;
  it("requests a server preview only after the owner opens the Lab", async () => {
    render(page("owner"));
    expect(api.read).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Explore v sensitivity" }));
    expect(api.read).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Open experimental VIKOR Lab" }));
    await screen.findByRole("table", { name: "Confirmed VIKOR ranking" });
    expect(api.read).toHaveBeenCalledOnce();
  });
  it("keeps the existing read-only preview for non-owners", () => {
    render(page("participant"));
    fireEvent.click(screen.getByRole("button", { name: "Explore v sensitivity" }));
    fireEvent.click(screen.getByRole("button", { name: "Open experimental VIKOR Lab" }));
    expect(screen.queryByRole("button", { name: "Save scenario" })).not.toBeInTheDocument();
    expect(api.read).not.toHaveBeenCalled();
  });
});
