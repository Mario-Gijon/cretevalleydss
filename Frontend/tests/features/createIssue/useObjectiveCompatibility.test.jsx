import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useObjectiveCompatibility } from "../../../src/features/createIssue/hooks/useObjectiveCompatibility";
import { getIssueDraftObjectiveCompatibility } from "../../../src/services/issueDraft.service";

vi.mock("../../../src/services/issueDraft.service", () => ({ getIssueDraftObjectiveCompatibility: vi.fn() }));
vi.mock("../../../src/features/createIssue/logic/createIssueDisplayLabels", () => ({
  getEffectiveGisEvaluationMode: () => "expert",
}));

const criterion = { id: "a", name: "Area", evaluationMode: "objective", gisSource: { provider: "cretevalley-gis" } };
const alternative = (id) => ({ id, gisSource: { provider: "cretevalley-gis", publicationId: "pub", geometryId: id } });
const initial = {
  inputContractVersion: 2, draftId: "draft", synchronized: true, draftVersion: 4,
  selectedModel: { _id: "model" }, criteria: [criterion], alternatives: [alternative("x")],
};
const response = (version = 4, modelId = "model", mode = "objective") => ({
  contractVersion: 2, draftVersion: version, modelId,
  criteria: [{ criterionId: "a", requestedMode: mode, unit: "ha" }],
});
function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

describe("authoritative verification", () => {
  it("waits for autosave and hides old responses during concurrent changes", async () => {
    const first = deferred();
    const second = deferred();
    getIssueDraftObjectiveCompatibility.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { result, rerender } = renderHook((props) => useObjectiveCompatibility(props), { initialProps: initial });
    expect(result.current.status).toBe("loading");
    rerender({ ...initial, synchronized: false, selectedModel: { _id: "other" }, alternatives: [alternative("y")] });
    expect(result.current).toMatchObject({ status: "waiting", reports: [] });
    expect(getIssueDraftObjectiveCompatibility.mock.calls[0][1].aborted).toBe(true);
    await act(async () => first.resolve(response()));
    expect(result.current.reports).toEqual([]);
    rerender({ ...initial, draftVersion: 5, selectedModel: { _id: "other" }, alternatives: [alternative("y")] });
    await act(async () => second.resolve(response(5, "other")));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.reports[0].unit).toBe("ha");
  });

  it("rejects stale versions and modes, and supports retry after network errors", async () => {
    getIssueDraftObjectiveCompatibility.mockResolvedValueOnce(response(3))
      .mockResolvedValueOnce(response(4, "model", "expert"))
      .mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(response());
    const { result } = renderHook(() => useObjectiveCompatibility(initial));
    await waitFor(() => expect(result.current.status).toBe("stale"));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe("stale"));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe("error"));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe("ready"));
  });

  it("does not request verification for legacy or manual-only drafts", () => {
    getIssueDraftObjectiveCompatibility.mockClear();
    const { result, rerender } = renderHook((props) => useObjectiveCompatibility(props), {
      initialProps: { ...initial, inputContractVersion: undefined },
    });
    expect(result.current.status).toBe("idle");
    rerender({ ...initial, criteria: [{ id: "m", name: "Manual", evaluationMode: "expert" }] });
    expect(result.current.status).toBe("idle");
    rerender({ ...initial, criteria: [{ ...criterion, evaluationMode: "expert" }] });
    expect(result.current.status).toBe("idle");
    rerender({ ...initial, alternatives: [...initial.alternatives, { id: "manual" }] });
    expect(result.current.status).toBe("idle");
    rerender({ ...initial, alternatives: [] });
    expect(result.current.status).toBe("idle");
    expect(getIssueDraftObjectiveCompatibility).not.toHaveBeenCalled();
  });

  it("keeps unchanged measurements visible while another mode is saved and checked", async () => {
    const other = { ...criterion, id: "b", name: "Slope", gisSource: { provider: "cretevalley-gis", criterionId: "slope" } };
    const first = { ...response(), criteria: [
      { criterionId: "a", requestedMode: "objective", unit: "ha", measurements: [{ alternativeId: "x", eligible: true, evaluationValue: 35 }] },
      { criterionId: "b", requestedMode: "objective", unit: "%" },
    ] };
    const next = deferred();
    getIssueDraftObjectiveCompatibility.mockResolvedValueOnce(first).mockReturnValueOnce(next.promise);
    const props = { ...initial, criteria: [criterion, other] };
    const { result, rerender } = renderHook((value) => useObjectiveCompatibility(value), { initialProps: props });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    const changed = { ...props, criteria: [criterion, { ...other, evaluationMode: "expert" }], synchronized: false };
    rerender(changed);
    expect(result.current.status).toBe("waiting");
    expect(result.current.reports).toEqual([first.criteria[0]]);
    expect(getIssueDraftObjectiveCompatibility).toHaveBeenCalledTimes(1);
    rerender({ ...changed, synchronized: true, draftVersion: 5 });
    expect(result.current.status).toBe("loading");
    expect(result.current.reports).toEqual([first.criteria[0]]);
    await act(async () => next.resolve({ ...first, draftVersion: 5, criteria: [first.criteria[0],
      { criterionId: "b", requestedMode: "expert" }] }));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    rerender({ ...changed, alternatives: [alternative("new")], synchronized: false });
    expect(result.current.reports).toEqual([]);
  });
});
