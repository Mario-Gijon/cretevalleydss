import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../../../../../src/context/auth/auth.context";
import { FinishedIssueDialogContext } from "../../../../../src/features/finishedIssueDialog/context/finishedIssueDialog.context";
import PrivateWeightDeclaredLab from "../../../../../src/features/finishedIssueDialog/sections/experimentalLab/PrivateWeightDeclaredLab.jsx";
import { privateCriterionWeights, readPrivateWeightCurve, readEdasEditorContract } from "../../../../../src/features/finishedIssueDialog/sections/experimentalLab/edasWeightsTransport.js";
import { supportsExperimentalLab } from "../../../../../src/features/createIssue/hooks/useExperimentalLabSelection";

const api = vi.hoisted(() => ({ read: vi.fn(), preview: vi.fn(), curve: vi.fn(), save: vi.fn() }));
vi.mock("../../../../../src/services/experimentalLab.service.js", () => ({
  privateWeightClients: { aras: api, marcos: api }, edasWeightsClient: {},
  experimentalLabClient: {}, vikorStrategyClient: {}, waspasExperimentClient: {},
}));
const id = c => c.repeat(24), hash = n => String(n).padStart(64, "0");
const token = { version: 1, stageResultId: id("1"), executionAttemptId: id("2"), modelId: id("3"), snapshotHash: hash(4) };
const initial = { base: token, hash: hash(5), weights: [{ criterionId: "x", weight: .613 }, { criterionId: "y", weight: .387 }],
  official: { hash: hash(5), weights: [.613, .387], scores: [.8, .2], ranks: [1, 2], ranking: [0, 1], discriminates: true },
  grid: { status: "ready" } };
function payload(model, enabled = true) {
  return { issue: { id: id("4"), enableExperimentalLab: enabled,
    experimentalLabCapability: { version: 1, contract: model + "NumericWeightsV1" } },
    lifecycle: { active: false, currentStage: "finished" }, models: { base: { id: id("3"), technical: { apiModelKey: model } } },
    criteria: { nodes: [{ id: "x", name: "X" }, { id: "y", name: "Y" }] },
    alternatives: [{ id: "A", name: "A" }, { id: "B", name: "B" }] };
}
function curve(model) {
  const contract = readEdasEditorContract(initial, payload(model), model);
  const values = [...new Set([...Array.from({ length: 101 }, (_, i) => i / 100), .613])].sort((a,b) => a-b);
  const entries = [], samples = values.map((weight, i) => {
    const h = hash(i + 10);
    entries.push({ hash: h, weights: privateCriterionWeights(contract, 0, weight), status: "valid",
      scores: [.3, .7], ranks: [2, 1], ranking: [1, 0], discriminates: true });
    return { weight, hash: h };
  });
  return { status: "ready", version: 1, source: "precomputed", base: token, criterionId: "x",
    alternativeIds: ["A", "B"], samples, entries };
}
function page(model, account = "one", enabled = true) {
  return <AuthContext.Provider value={{ value: { id: account } }}>
    <FinishedIssueDialogContext.Provider value={{ dialog: { payload: payload(model, enabled) },
      lab: { refreshPayload: vi.fn(), showSnackbarAlert: vi.fn() } }}>
      <PrivateWeightDeclaredLab model={model} />
    </FinishedIssueDialogContext.Provider>
  </AuthContext.Provider>;
}
const confirmed = { base: token, hash: hash(5), weights: initial.weights, status: "ranked", confirmationToken: "signed",
  ranking: [{ alternativeId: "A", score: .8, rank: 1 }, { alternativeId: "B", score: .2, rank: 2 }] };
beforeEach(() => {
  api.read.mockReset().mockResolvedValue({ success: true, data: initial });
  api.preview.mockReset().mockResolvedValue({ success: true, data: confirmed });
  api.curve.mockReset().mockResolvedValue({ success: true, data: curve("aras") });
  api.save.mockReset().mockResolvedValue({ success: true, data: { scenarioId: id("5") } });
});

describe.each(["aras", "marcos"])("%s shared weight editor", model => {
  it("opts in by matching capability and keeps the ranking mounted through keyboard edits", async () => {
    expect(supportsExperimentalLab({ apiModelKey: model, experimentalLabCapability: payload(model).issue.experimentalLabCapability })).toBe(true);
    expect(supportsExperimentalLab({ apiModelKey: "unknown", experimentalLabCapability: payload(model).issue.experimentalLabCapability })).toBe(false);
    render(page(model));
    const ranking = await screen.findByLabelText("Experimental result ranking");
    await waitFor(() => expect(api.curve).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole("button", { name: "Save scenario" })).toBeDisabled());
    await waitFor(() => expect(api.preview).toHaveBeenCalled());
    const slider = screen.getByRole("slider", { name: "Criterion weight" });
    fireEvent.keyDown(slider, { key: "ArrowRight", code: "ArrowRight" });
    expect(screen.getByLabelText("Experimental result ranking")).toBe(ranking);
    expect(screen.getByRole("button", { name: "Save scenario" })).toBeDisabled();
  });

  it("does no Lab requests while off", async () => {
    render(page(model, "one", false));
    expect(screen.getByText("Experimental Lab is unavailable.")).toBeInTheDocument();
    expect(api.read).not.toHaveBeenCalled();
    expect(api.curve).not.toHaveBeenCalled();
    expect(api.preview).not.toHaveBeenCalled();
  });

  it("drops old account confirmations and retries the same private save", async () => {
    let finish;
    const pending = new Promise(resolve => { finish = resolve; });
    api.preview.mockReturnValueOnce(pending);
    api.save.mockResolvedValueOnce({ success: true, data: { status: "pending" } });
    const view = render(page(model));
    await waitFor(() => expect(api.preview).toHaveBeenCalledTimes(1));
    view.rerender(page(model, "two"));
    await waitFor(() => expect(api.preview).toHaveBeenCalledTimes(2));
    await act(async () => finish({ success: true, data: confirmed }));
    fireEvent.change(screen.getByRole("textbox", { name: "Scenario name" }), { target: { value: "Private" } });
    const save = screen.getByRole("button", { name: "Save scenario" });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    await screen.findByText(/Save is pending/);
    fireEvent.click(save);
    await screen.findByText("Scenario saved.");
    expect(api.save.mock.calls[0]).toEqual(api.save.mock.calls[1]);
    expect(api.save.mock.calls[0][1]).not.toHaveProperty("targetModelId");
  });
});

it("rejects stale curves and preserves gaps without interpolation", () => {
  const contract = readEdasEditorContract(initial, payload("aras"), "aras");
  const data = curve("aras");
  data.entries[20] = { hash: data.samples[20].hash, status: "undefined" };
  const samples = readPrivateWeightCurve(data, contract, 0);
  expect(samples.get(.2)).toEqual({ gap: true });
  expect(samples.get(.205)).toBeUndefined();
  expect(readPrivateWeightCurve({ ...data, base: { ...token, snapshotHash: hash(9) } }, contract, 0)).toBeNull();
  expect(privateCriterionWeights({ ...contract, model: "marcos", base: { weights: [1, 0] } }, 0, .4)).toEqual([.4, .6]);
  expect(privateCriterionWeights({ ...contract, base: { weights: [1, 0] } }, 0, .4)).toBeNull();
});
