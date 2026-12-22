import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FinishedIssueDialogContext } from "../../../../../src/features/finishedIssueDialog/context/finishedIssueDialog.context";
import { AuthContext } from "../../../../../src/context/auth/auth.context";
import WaspasExperiments from "../../../../../src/features/finishedIssueDialog/sections/experimentalLab/WaspasExperiments.jsx";

const api = vi.hoisted(() => ({ read: vi.fn(), preview: vi.fn(), confirm: vi.fn(), save: vi.fn() }));
vi.mock("../../../../../src/services/experimentalLab.service.js", () => ({ waspasExperimentClient: api }));
const base = { version: 1, stageResultId: "stage", executionAttemptId: "attempt", modelId: "model", snapshotHash: "a".repeat(64) };
const lab = { base, criterionIds: ["cost", "quality"], weights: [.4,.6], alternativeIds: ["a","b"], lambda: .5, grid: { status: "legacy" } };
const result = { base, hash: "b".repeat(64), previewToken: "signed", scores: [1.6,1.4], ranks: [1,2], ranking: [0,1], status: "ranked" };
const waitOptions = { timeout: 5000 };
const renderLab = (accountId = "expert") => render(<AuthContext.Provider value={{ value: { id: accountId } }}><FinishedIssueDialogContext.Provider value={{ dialog: { payload: {
  issue: { id: "1".repeat(24), owner: { id: "owner" } }, alternatives: [{ id: "a", name: "A" }, { id: "b", name: "B" }],
  criteria: { nodes: [{ id: "cost", name: "Cost" }, { id: "quality", name: "Quality" }] },
} } }}><WaspasExperiments /></FinishedIssueDialogContext.Provider></AuthContext.Provider>);

beforeEach(() => {
  vi.stubGlobal("PointerEvent", class extends MouseEvent {
    constructor(type, options = {}) { super(type, options); this.pointerId = options.pointerId; this.isPrimary = true; }
  });
  vi.resetAllMocks();
  api.read.mockResolvedValue({ success: true, data: lab });
  api.preview.mockResolvedValue({ success: true, data: result });
  api.confirm.mockResolvedValue({ success: true, data: { ...result, confirmed: true, confirmationToken: "confirmed-proof" } });
});
afterEach(() => vi.unstubAllGlobals());

describe("WASPAS experiment interface", () => {
  it("lets an expert save a privately confirmed preview", async () => {
    api.save.mockResolvedValueOnce({ success: true, data: { status: "ready", scenarioId: "saved" } });
    renderLab();
    await waitFor(() => expect(api.preview).toHaveBeenCalled(), waitOptions);
    const button = screen.getByRole("button", { name: "Confirm on server" });
    await waitFor(() => expect(button).toBeEnabled(), waitOptions);
    fireEvent.click(button);
    await screen.findByText("Server confirmation complete.", {}, waitOptions);
    expect(api.confirm).toHaveBeenCalledWith("1".repeat(24), base,
      { lambda: .5, weights: { criterionId: "cost", weight: .4 } }, result.hash, "signed");
    fireEvent.change(screen.getByRole("textbox", { name: "Scenario name" }), { target: { value: "Expert trial" } });
    const save = screen.getByRole("button", { name: "Save scenario" });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await screen.findByText("Scenario saved.");
    expect(api.save).toHaveBeenCalledWith("1".repeat(24), expect.objectContaining({
      scenarioName: "Expert trial", waspasScenario: expect.objectContaining({ confirmationToken: "confirmed-proof" }),
    }));
  });
  it("saves only after confirmation and retains the request ID for a pending retry", async () => {
    api.save.mockResolvedValueOnce({ success: true, data: { status: "pending" } })
      .mockResolvedValueOnce({ success: true, data: { status: "ready", scenarioId: "saved" } })
      .mockResolvedValueOnce({ success: true, data: { status: "ready", scenarioId: "another" } });
    renderLab("owner");
    const save = await screen.findByRole("button", { name: "Save scenario" });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Scenario name" }), { target: { value: " Trial " } });
    const confirm = screen.getByRole("button", { name: "Confirm on server" });
    await waitFor(() => expect(confirm).toBeEnabled(), waitOptions);
    fireEvent.click(confirm);
    await waitFor(() => expect(save).toBeEnabled(), waitOptions);
    fireEvent.click(save);
    await screen.findByText("Save is pending. Retry the same request.");
    fireEvent.click(save);
    await screen.findByText("Scenario saved.");
    const first = api.save.mock.calls[0][1], second = api.save.mock.calls[1][1];
    expect(first).toEqual(second);
    expect(first).toMatchObject({ targetModelId: base.modelId, scenarioName: "Trial", waspasScenario: {
      base, hash: result.hash, confirmationToken: "confirmed-proof", input: { lambda: .5, weights: { criterionId: "cost", weight: .4 } },
    } });
    expect(first.waspasScenario.requestId).toMatch(/^[a-f0-9-]{36}$/);
    expect(first.waspasScenario).not.toHaveProperty("scores");
    fireEvent.change(screen.getByRole("spinbutton", { name: "Balance λ" }), { target: { value: ".8" } });
    await waitFor(() => expect(api.preview.mock.calls.at(-1)?.[2]?.lambda).toBe(.8), waitOptions);
    await waitFor(() => expect(confirm).toBeEnabled(), waitOptions);
    fireEvent.click(confirm);
    await waitFor(() => expect(save).toBeEnabled(), waitOptions);
    fireEvent.click(save);
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(3), waitOptions);
    expect(api.save.mock.calls[2][1].waspasScenario.requestId).not.toBe(first.waspasScenario.requestId);
  });
  it("requires a distinct server confirmation and clears it when it expires", async () => {
    api.confirm.mockResolvedValueOnce({ success: true, data: { ...result, confirmed: true } });
    api.save.mockResolvedValueOnce({ success: false, error: { code: "LAB_PREVIEW_STALE" } });
    renderLab("owner");
    const save = await screen.findByRole("button", { name: "Save scenario" });
    fireEvent.change(screen.getByRole("textbox", { name: "Scenario name" }), { target: { value: "Trial" } });
    const confirm = screen.getByRole("button", { name: "Confirm on server" });
    await waitFor(() => expect(confirm).toBeEnabled(), waitOptions);
    fireEvent.click(confirm);
    await screen.findByText(/Confirmation is unavailable/);
    expect(save).toBeDisabled();
    fireEvent.click(confirm);
    await waitFor(() => expect(save).toBeEnabled(), waitOptions);
    fireEvent.click(save);
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1), waitOptions);
    await waitFor(() => expect(save).toBeDisabled(), waitOptions);
  });
  it("does not request previews while dragging and sends the final combined input", async () => {
    renderLab();
    await waitFor(() => expect(api.preview).toHaveBeenCalledTimes(1), waitOptions);
    api.preview.mockClear();
    fireEvent.pointerDown(screen.getByRole("slider", { name: "Balance λ" }), { button: 0, pointerId: 7 });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Balance λ" }), { target: { value: ".8" } });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 350)); });
    expect(api.preview).not.toHaveBeenCalled();
    fireEvent.pointerUp(window, { pointerId: 7 });
    await waitFor(() => expect(api.preview).toHaveBeenCalledTimes(1), waitOptions);
    fireEvent.click(screen.getByRole("button", { name: "Full vector" }));
    await waitFor(() => expect(api.preview).toHaveBeenCalledTimes(2), waitOptions);
    expect(api.preview.mock.calls.at(-1)[2]).toEqual({ lambda: .8, weights: { weights: [
      { criterionId: "cost", weight: .4 }, { criterionId: "quality", weight: .6 }] } });
  });
  it("allows an unchanged historical vector when editing the balance", async () => {
    api.read.mockResolvedValue({ success: true, data: { ...lab, weights: [.3, .5] } });
    renderLab();
    await screen.findByRole("button", { name: "Full vector" });
    fireEvent.click(screen.getByRole("button", { name: "Full vector" }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "Balance λ" }), { target: { value: ".8" } });
    await waitFor(() => expect(api.preview).toHaveBeenLastCalledWith("1".repeat(24), base,
      { lambda: .8, weights: { weights: [{ criterionId: "cost", weight: .3 }, { criterionId: "quality", weight: .5 }] } }, expect.any(AbortSignal)), waitOptions);
  });
});
