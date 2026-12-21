import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import VikorWeightsLab from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/VikorWeightsLab.jsx";
import { canonicalVikorWeights, readVikorGridPreview, vikorCriterionWeights } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/vikorWeightExperiment.js";

const api = vi.hoisted(() => ({ readWeights: vi.fn(), previewWeights: vi.fn(), save: vi.fn() }));
vi.mock("../../../../../src/services/experimentalLab.service.js", () => ({ vikorStrategyClient: api }));
const base = { version: 1, stageResultId: "stage", executionAttemptId: "attempt", modelId: "model", snapshotHash: "b".repeat(64) };
const contract = { attemptId: "attempt", v: .5, criteria: [{ id: "c0", name: "Capacity" }, { id: "c1", name: "Cost" }],
  lines: [{ id: "a", name: "North" }, { id: "b", name: "Central" }] };
const lab = { base, v: .5, criterionIds: ["c0", "c1"], alternativeIds: ["a", "b"], weights: [.6, .4],
  canSave: true, grid: { status: "unavailable" } };
function response(input, canSave = true) {
  return { success: true, data: { base, ...input, hash: "a".repeat(64), previewToken: canSave ? "signed" : null,
    ranking: [{ id: "a", name: "North", rank: 1, score: .8, q: .2 },
      { id: "b", name: "Central", rank: 2, score: .2, q: .8 }],
    vikorRanking: { version: 1, status: "ranked", alternativeIds: ["a", "b"], ranks: [1, 2], leaderIds: ["a"], lastIds: ["b"] },
    solution: ["a"] } };
}
beforeEach(() => {
  vi.resetAllMocks();
  api.readWeights.mockResolvedValue({ success: true, data: lab });
  api.previewWeights.mockImplementation(async (_id, _base, input) => response(input));
  api.save.mockResolvedValue({ success: true, data: { scenarioId: "saved" } });
});

describe("VIKOR weight experiments", () => {
  it("uses only exact anchored grid points and validates proportional or full vectors", () => {
    const redistributed = vikorCriterionWeights([.2, .5, .3], 1, .2);
    expect(redistributed[0]).toBeCloseTo(.32, 14);
    expect(redistributed.slice(1)).toEqual([.2, .48]);
    expect(vikorCriterionWeights([1, 0], 0, .5)).toBeNull();
    expect(canonicalVikorWeights([.2, .7, .2])).toBeNull();
    const gridLab = { ...lab, grid: { curves: {
      strategy: { samples: [{ x: .75, weights: [.6, .4], scores: [.8, .2], ranks: [1, 2] }] },
      criteria: [{ criterionId: "c0", samples: [{ x: .5, weights: [.5, .5], scores: [.2, .8], ranks: [2, 1] }] }],
    } } };
    expect(readVikorGridPreview(gridLab, contract, { v: .75, weights: [.6, .4] }).ranking[0].id).toBe("a");
    expect(readVikorGridPreview(gridLab, contract, { v: .5, weights: [.5, .5] }).ranking[0].id).toBe("b");
    expect(readVikorGridPreview(gridLab, contract, { v: .75, weights: [.5, .5] })).toBeNull();
    expect(readVikorGridPreview(gridLab, contract, { v: .51, weights: [.6, .4] })).toBeNull();
  });

  it("validates full weights and saves only the current server-confirmed vector", async () => {
    render(<VikorWeightsLab issueId="issue" contract={contract} local={() => null} />);
    await screen.findByRole("button", { name: "Full vector" });
    fireEvent.click(screen.getByRole("button", { name: "Full vector" }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "Capacity" }), { target: { value: ".2" } });
    expect(screen.getAllByRole("alert").some((el) => /normalized weight vector/.test(el.textContent))).toBe(true);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Cost" }), { target: { value: ".8" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Strategy coefficient (v)" }), { target: { value: ".85" } });
    fireEvent.change(screen.getByLabelText("Scenario name"), { target: { value: "Weights" } });
    const save = screen.getByRole("button", { name: "Save scenario" });
    expect(save).toBeDisabled();
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    await screen.findByText("Scenario saved.");
    expect(api.save.mock.calls[0][1].experimentalLab).toMatchObject({
      version: 3, input: { v: .85, weights: [.2, .8] }, previewToken: "signed", requestId: expect.any(String),
    });
  });

  it("ignores a borrowed or out-of-order response and keeps participants read-only", async () => {
    let release;
    api.readWeights.mockResolvedValue({ success: true, data: { ...lab, canSave: false } });
    api.previewWeights.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }))
      .mockImplementation(async (_id, _base, input) => response({ ...input, weights: [.1, .9] }, false));
    render(<VikorWeightsLab issueId="issue" contract={contract} local={() => null} />);
    await screen.findByRole("spinbutton", { name: "Strategy coefficient (v)" });
    await waitFor(() => expect(api.previewWeights).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByRole("spinbutton", { name: "Strategy coefficient (v)" }), { target: { value: ".75" } });
    await screen.findByText(/could not be confirmed/);
    release(response({ v: .5, weights: [.6, .4] }, false));
    expect(screen.queryByRole("button", { name: "Save scenario" })).not.toBeInTheDocument();
    expect(api.save).not.toHaveBeenCalled();
  });
});
