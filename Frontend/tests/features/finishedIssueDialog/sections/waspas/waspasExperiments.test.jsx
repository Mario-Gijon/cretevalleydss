import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FinishedIssueDialogContext } from "../../../../../src/features/finishedIssueDialog/context/finishedIssueDialog.context";
import WaspasExperiments from "../../../../../src/features/finishedIssueDialog/sections/experimentalLab/WaspasExperiments.jsx";

const api = vi.hoisted(() => ({ read: vi.fn(), preview: vi.fn(), confirm: vi.fn() }));
vi.mock("../../../../../src/services/experimentalLab.service.js", () => ({ waspasExperimentClient: api }));
const base = { version: 1, stageResultId: "stage", executionAttemptId: "attempt", modelId: "model", snapshotHash: "a".repeat(64) };
const lab = { base, criterionIds: ["cost", "quality"], weights: [.4,.6], alternativeIds: ["a","b"], lambda: .5, grid: { status: "legacy" } };
const result = { base, hash: "b".repeat(64), previewToken: "signed", scores: [1.6,1.4], ranks: [1,2], ranking: [0,1], status: "ranked" };
const waitOptions = { timeout: 5000 };
const renderLab = () => render(<FinishedIssueDialogContext.Provider value={{ dialog: { payload: {
  issue: { id: "1".repeat(24) }, alternatives: [{ id: "a", name: "A" }, { id: "b", name: "B" }],
  criteria: { nodes: [{ id: "cost", name: "Cost" }, { id: "quality", name: "Quality" }] },
} } }}><WaspasExperiments /></FinishedIssueDialogContext.Provider>);

beforeEach(() => {
  vi.stubGlobal("PointerEvent", class extends MouseEvent {
    constructor(type, options = {}) { super(type, options); this.pointerId = options.pointerId; this.isPrimary = true; }
  });
  vi.resetAllMocks();
  api.read.mockResolvedValue({ success: true, data: lab });
  api.preview.mockResolvedValue({ success: true, data: result });
  api.confirm.mockResolvedValue({ success: true, data: { ...result, confirmed: true } });
});
afterEach(() => vi.unstubAllGlobals());

describe("WASPAS experiment interface", () => {
  it("confirms a server preview with its proof and exposes no save action", async () => {
    renderLab();
    await waitFor(() => expect(api.preview).toHaveBeenCalled(), waitOptions);
    const button = screen.getByRole("button", { name: "Confirm on server" });
    await waitFor(() => expect(button).toBeEnabled(), waitOptions);
    fireEvent.click(button);
    await screen.findByText("Server confirmation complete.", {}, waitOptions);
    expect(api.confirm).toHaveBeenCalledWith("1".repeat(24), base,
      { lambda: .5, weights: { criterionId: "cost", weight: .4 } }, result.hash, "signed");
    expect(screen.queryByRole("button", { name: /save/i })).toBeNull();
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
