import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../../../../../src/context/auth/auth.context";
import { FinishedIssueDialogContext } from "../../../../../src/features/finishedIssueDialog/context/finishedIssueDialog.context";
import VikorLabSection from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/VikorLabSection.jsx";
import native from "../experimentalLab/fixtures/vikorSliderNative.json";
import VikorScenarioPreview from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/VikorScenarioPreview.jsx";

const api = vi.hoisted(() => ({ read: vi.fn(), preview: vi.fn(), save: vi.fn() }));
vi.mock("../../../../../src/services/experimentalLab.service.js", () => ({ vikorStrategyClient: api }));
vi.mock("react-chartjs-2", () => ({ Line: () => <div data-testid="vikor-chart" /> }));
const base = { version: 1, stageResultId: "stage", executionAttemptId: "attempt", modelId: "model", snapshotHash: "b".repeat(64) };
const preview = (v) => ({ success: true, data: { base, v, hash: "a".repeat(64), previewToken: `signed-${v}`,
  ranking: [{ id: "a", name: "Alpha", rank: 1, score: 1 - .12345678901234567, q: .12345678901234567 },
    { id: "b", name: "Beta", rank: 2, score: 1 - .8765432109876543, q: .8765432109876543 }],
  vikorRanking: { version: 1, status: "ranked", alternativeIds: ["a", "b"], ranks: [1, 2], leaderIds: ["a"], lastIds: ["b"] }, solution: ["a"] } });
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
    await screen.findByRole("table", { name: "Experimental result ranking" });
    expect(screen.getByRole("cell", { name: "Score 0.8765432109876543" })).toHaveTextContent("0.877");
    expect(screen.queryByText(/Scores are 1 − Q|Compromise set:/)).not.toBeInTheDocument();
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
    await screen.findByRole("table", { name: "Experimental result ranking" });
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
    await screen.findByRole("table", { name: "Experimental result ranking" });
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
    await screen.findByRole("table", { name: "Experimental result ranking" });
    fireEvent.click(screen.getByRole("button", { name: "Save scenario" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start a new save request" }));
    await waitFor(() => expect(api.preview).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save scenario" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Save scenario" }));
    await screen.findByText("Scenario saved.");
    expect(api.save.mock.calls[0][1].experimentalLab.requestId)
      .not.toBe(api.save.mock.calls[1][1].experimentalLab.requestId);
  });

  it("keeps the previous ranking mounted while quick changes await confirmation", async () => {
    let finish;
    api.preview.mockImplementation(async (_id, _base, v) => v === .75 ? preview(v)
      : new Promise((resolve) => { finish = () => resolve(preview(v)); }));
    const p = props(), { rerender } = render(<VikorScenarioPreview {...p} />);
    fireEvent.change(screen.getByLabelText("Scenario name"), { target: { value: "Name" } });
    const table = await screen.findByRole("table", { name: "Experimental result ranking" });
    const first = table.querySelector('[data-ranking-tone="green"]');
    rerender(<VikorScenarioPreview {...p} v={.76} />);
    rerender(<VikorScenarioPreview {...p} v={.77} />);
    expect(screen.getByText("Showing the last confirmed result for v = 0.75.")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Experimental result ranking" })).toBe(table);
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeDisabled();
    await waitFor(() => expect(api.preview).toHaveBeenLastCalledWith("issue", base, .77, expect.any(AbortSignal)));
    expect(api.preview.mock.calls.some(([, , v]) => v === .76)).toBe(false);
    finish();
    await waitFor(() => expect(screen.queryByText(/last confirmed result/)).not.toBeInTheDocument());
    expect(screen.getByRole("table", { name: "Experimental result ranking" })).toBe(table);
    expect(table.querySelector('[data-ranking-tone="green"]')).toBe(first);
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeEnabled();
    expect(api.save).not.toHaveBeenCalled();
  });

  it("shows exact official tie groups and refuses inconsistent rank evidence", async () => {
    const tied = preview(.75);
    tied.data.ranking = [
      { id: "a", name: "Alpha", rank: 1, q: 0, score: 1 },
      { id: "b", name: "Beta", rank: 1, q: 0, score: 1 },
      { id: "c", name: "Gamma", rank: 3, q: 1, score: 0 },
    ];
    tied.data.vikorRanking = { version: 1, status: "shared-lead", alternativeIds: ["a", "b", "c"],
      ranks: [1, 1, 3], leaderIds: ["a", "b"], lastIds: ["c"] };
    tied.data.solution = ["a", "b"];
    api.preview.mockResolvedValue(tied);
    const { rerender } = render(<VikorScenarioPreview {...props()} />);
    const table = await screen.findByRole("table", { name: "Experimental result ranking" });
    expect([...table.querySelectorAll("[data-ranking-tone]")].map((r) => r.dataset.rankingTone))
      .toEqual(["green", "green", "red"]);
    const invalid = preview(.5);
    invalid.data.vikorRanking.leaderIds = ["b"];
    api.preview.mockResolvedValue(invalid);
    rerender(<VikorScenarioPreview {...props()} v={.5} />);
    await screen.findByText(/could not be confirmed/);
    expect(screen.getByRole("table", { name: "Experimental result ranking" })).toBeInTheDocument();
    expect(screen.getByText("Showing the last confirmed result for v = 0.75.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeDisabled();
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
      <VikorLabSection execution={execution} />
    </FinishedIssueDialogContext.Provider>
  </AuthContext.Provider>;
  it("requests a server preview when the owner enters the Lab", async () => {
    render(page("owner"));
    expect(screen.getByRole("spinbutton", { name: "Strategy coefficient (v)" })).toHaveValue(.75);
    expect(screen.queryByRole("button", { name: /open experimental|close experimental/i })).not.toBeInTheDocument();
    await screen.findByRole("table", { name: "Experimental result ranking" });
    expect(api.read).toHaveBeenCalledOnce();
  });
  it("updates the preview from the slider keyboard without saving", async () => {
    const user = userEvent.setup();
    render(page("owner"));
    await screen.findByRole("table", { name: "Experimental result ranking" });
    const slider = screen.getByRole("slider", { name: "Adjust strategy coefficient" });
    slider.focus();
    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(api.preview).toHaveBeenLastCalledWith("issue", base, .76, expect.any(AbortSignal)));
    expect(api.save).not.toHaveBeenCalled();
  });
  it("does not confirm or save a held pointer setting before release", async () => {
    render(page("owner"));
    await screen.findByRole("table", { name: "Experimental result ranking" });
    fireEvent.change(screen.getByLabelText("Scenario name"), { target: { value: "Held" } });
    const save = screen.getByRole("button", { name: "Save scenario" });
    expect(save).toBeEnabled();
    api.preview.mockClear();
    fireEvent(screen.getByRole("slider", { name: "Adjust strategy coefficient" }).closest(".MuiSlider-root"), new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByRole("spinbutton", { name: "Strategy coefficient (v)" }), { target: { value: ".7" } });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)); });
    expect(api.preview).not.toHaveBeenCalled();
    expect(save).toBeDisabled();
    fireEvent(window, new MouseEvent("pointerup", { bubbles: true, button: 0 }));
    await waitFor(() => expect(api.preview).toHaveBeenCalledOnce());
    await waitFor(() => expect(save).toBeEnabled());
    expect(api.save).not.toHaveBeenCalled();
  });
  it("keeps the read-only ranking mounted when an exact tie needs the server", () => {
    const official = native.find((f) => f.name === "flat").official;
    const ids = official.evidence.alternativeIds;
    const value = { modelApiKey: "vikor", sourcePhase: 0, rawOutput: { vikorRanking: official.evidence },
      stageAnalyses: { alternativeEvaluation: { apiModelKey: "vikor", analysis: { facts: {
        available: true, sourcePhase: 0, attemptId: "attempt", v: official.v, compromise: { status: "verified" },
        items: ids.map((id, i) => ({ id, name: id, s: official.s[i], r: official.r[i], q: official.q[i] })),
      } } } } };
    render(<AuthContext.Provider value={{ value: null }}>
      <FinishedIssueDialogContext.Provider value={{ dialog: { payload: { issue: { id: "issue", owner: { id: "owner" } } } } }}>
        <VikorLabSection execution={value} />
      </FinishedIssueDialogContext.Provider>
    </AuthContext.Provider>);
    const table = screen.getByRole("table", { name: "Experimental result ranking" });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Strategy coefficient (v)" }), { target: { value: ".5" } });
    expect(screen.getByRole("table", { name: "Experimental result ranking" })).toBe(table);
    expect(screen.getByText(/last available ranking for v = 0.37/i)).toBeInTheDocument();
    expect(api.preview).not.toHaveBeenCalled();
    expect(api.save).not.toHaveBeenCalled();
  });

  it("offers a verified preview and private save to a participant", async () => {
    render(page("participant"));
    expect(screen.getByRole("spinbutton", { name: "Strategy coefficient (v)" })).toHaveValue(.75);
    await screen.findByRole("table", { name: "Experimental result ranking" });
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeInTheDocument();
    expect(api.read).toHaveBeenCalled();
  });
});
