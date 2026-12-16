import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useIssueDraftAutosave } from "../../../src/features/createIssue/hooks/useIssueDraftAutosave";
import {
  discardIssueDraft,
  getIssueDraft,
  updateIssueDraft,
} from "../../../src/services/issueDraft.service";

vi.mock("../../../src/services/issueDraft.service", () => ({
  startIssueDraft: vi.fn(),
  updateIssueDraft: vi.fn(),
  discardIssueDraft: vi.fn(),
  getIssueDraft: vi.fn(),
}));

const draft = { id: crypto.randomUUID(), version: 3, wizard: {} };
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
};

describe("shared draft autosave", () => {
  afterEach(() => vi.useRealTimers());

  it("accepts merged drafts without repeatedly saving retained fields or reordered keys", async () => {
    updateIssueDraft.mockReset();
    updateIssueDraft.mockResolvedValueOnce({ ...draft, version: 4, wizard: {
      expertWeights: { previous: 1 },
      criteriaWeightingConfig: { payload: { weightsByCriterion: { a: 1 } }, mode: "creatorManual" },
      issueName: "Updated",
    } }).mockRejectedValue(new Error("Unexpected repeated save"));
    const { result } = renderHook(() => useIssueDraftAutosave(draft, { issueName: "Initial" }));
    const next = { issueName: "Updated", criteriaWeightingConfig: {
      mode: "creatorManual", payload: { weightsByCriterion: { a: 1 } },
    } };

    await act(async () => { await result.current.flush(next); });
    expect(updateIssueDraft).toHaveBeenCalledTimes(1);
    expect(result.current.status.kind).toBe("saved");
  });

  it("stops saving when the server changes submitted values", async () => {
    updateIssueDraft.mockReset();
    updateIssueDraft.mockResolvedValueOnce({ ...draft, version: 4, wizard: { issueName: "Server value" } })
      .mockRejectedValue(new Error("Unexpected repeated save"));
    const { result } = renderHook(() => useIssueDraftAutosave(draft, { issueName: "Initial" }));

    await act(async () => {
      await expect(result.current.flush({ issueName: "Updated" })).rejects.toMatchObject({ code: "DRAFT_CONFLICT" });
    });
    expect(updateIssueDraft).toHaveBeenCalledTimes(1);
    expect(result.current.status.kind).toBe("conflict");
  });

  it("retries an uncertain update with the same operation before navigation", async () => {
    updateIssueDraft.mockReset();
    updateIssueDraft.mockRejectedValueOnce(new Error("Connection interrupted"));
    updateIssueDraft.mockResolvedValueOnce({ ...draft, version: 4, wizard: { issueName: "Synthetic draft" } });
    const { result } = renderHook(() => useIssueDraftAutosave(draft, {}));
    const wizard = { issueName: "Synthetic draft" };

    await act(async () => {
      await expect(result.current.flush(wizard)).rejects.toThrow("Connection interrupted");
    });
    expect(result.current.status.kind).toBe("error");

    await act(async () => {
      await expect(result.current.flush(wizard)).resolves.toMatchObject({ version: 4 });
    });
    expect(updateIssueDraft.mock.calls[0][1]).toEqual(updateIssueDraft.mock.calls[1][1]);
    expect(result.current.status.kind).toBe("saved");
  });

  it("surfaces version conflicts without retrying at a newer version", async () => {
    vi.useFakeTimers();
    updateIssueDraft.mockReset();
    updateIssueDraft.mockRejectedValueOnce(Object.assign(new Error("Another tab saved"), { code: "DRAFT_CONFLICT" }));
    const { result, rerender } = renderHook(({ wizard }) => useIssueDraftAutosave(draft, wizard), {
      initialProps: { wizard: { issueName: "Saved version" } },
    });

    await act(async () => {
      await expect(result.current.flush({ issueName: "Stale edit" })).rejects.toThrow("Another tab saved");
    });
    rerender({ wizard: { issueName: "New local edit" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    expect(updateIssueDraft).toHaveBeenCalledTimes(1);
    expect(result.current.status).toEqual({ kind: "conflict", message: "Another tab saved" });
  });

  it("does not send a request when only the active wizard step changes", async () => {
    vi.useFakeTimers();
    updateIssueDraft.mockReset();
    const { rerender } = renderHook(({ wizard }) => useIssueDraftAutosave(draft, wizard), {
      initialProps: { wizard: { activeStep: 0, issueName: "Budget" } },
    });

    rerender({ wizard: { activeStep: 4, issueName: "Budget" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });

    expect(updateIssueDraft).not.toHaveBeenCalled();
  });

  it("groups consecutive Issue edits into one request after the 1200ms debounce", async () => {
    vi.useFakeTimers();
    updateIssueDraft.mockReset();
    updateIssueDraft.mockImplementation(async (_id, operation) => ({
      ...draft, version: operation.version + 1, wizard: operation.wizard,
    }));
    const { rerender } = renderHook(({ wizard }) => useIssueDraftAutosave(draft, wizard), {
      initialProps: { wizard: { activeStep: 0, issueName: "Initial" } },
    });

    rerender({ wizard: { activeStep: 1, issueName: "First change" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(800); });
    rerender({ wizard: { activeStep: 2, issueName: "Final change" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(1199); });
    expect(updateIssueDraft).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });

    expect(updateIssueDraft).toHaveBeenCalledTimes(1);
    expect(updateIssueDraft.mock.calls[0][1].wizard).toMatchObject({
      activeStep: 2,
      issueName: "Final change",
    });
  });

  it("flushes pending edits immediately for manual save and GIS synchronization", async () => {
    updateIssueDraft.mockReset();
    updateIssueDraft.mockResolvedValue({ ...draft, version: 4, wizard: { activeStep: 1, issueName: "GIS ready" } });
    const { result, rerender } = renderHook(({ wizard }) => useIssueDraftAutosave(draft, wizard), {
      initialProps: { wizard: { activeStep: 1, issueName: "Before edit" } },
    });
    const next = { activeStep: 1, issueName: "GIS ready" };

    rerender({ wizard: next });
    await act(async () => { await result.current.flush(next); });

    expect(updateIssueDraft).toHaveBeenCalledTimes(1);
    expect(updateIssueDraft.mock.calls[0][1].wizard).toEqual(next);
    expect(result.current.status.kind).toBe("saved");
  });

  it("returns to green when all pending edits are reverted before the debounce", async () => {
    vi.useFakeTimers();
    updateIssueDraft.mockReset();
    const savedWizard = { issueName: "A" };
    const { result, rerender } = renderHook(({ wizard }) => useIssueDraftAutosave(draft, wizard), {
      initialProps: { wizard: savedWizard },
    });

    rerender({ wizard: { issueName: "B" } });
    expect(result.current.status.kind).toBe("saving");
    rerender({ wizard: savedWizard });
    expect(result.current.status.kind).toBe("saved");
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });

    expect(updateIssueDraft).not.toHaveBeenCalled();
  });

  it("serializes a reverted state after an older in-flight response", async () => {
    vi.useFakeTimers();
    updateIssueDraft.mockReset();
    const firstWrite = deferred();
    updateIssueDraft
      .mockReturnValueOnce(firstWrite.promise)
      .mockResolvedValueOnce({ ...draft, version: 5, wizard: { issueName: "A" } });
    const savedWizard = { issueName: "A" };
    const { result, rerender } = renderHook(({ wizard }) => useIssueDraftAutosave(draft, wizard), {
      initialProps: { wizard: savedWizard },
    });

    rerender({ wizard: { issueName: "B" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    expect(updateIssueDraft).toHaveBeenCalledTimes(1);
    let manualSave;
    act(() => { manualSave = result.current.flush({ issueName: "B" }); });
    rerender({ wizard: savedWizard });
    let syncLatest;
    act(() => { syncLatest = result.current.flush(savedWizard); });

    await act(async () => {
      firstWrite.resolve({ ...draft, version: 4, wizard: { issueName: "B" } });
      await syncLatest;
      await manualSave;
    });

    expect(updateIssueDraft).toHaveBeenCalledTimes(2);
    expect(updateIssueDraft.mock.calls.map((call) => call[1].wizard.issueName)).toEqual(["B", "A"]);
    expect(updateIssueDraft.mock.calls[1][1].version).toBe(4);
    expect(result.current.status.kind).toBe("saved");
  });

  it("keeps an uncertain write idempotent and retries it before saving newer data", async () => {
    updateIssueDraft.mockReset();
    updateIssueDraft
      .mockRejectedValueOnce(new Error("Response lost after the server write"))
      .mockResolvedValueOnce({ ...draft, version: 4, wizard: { issueName: "B" } })
      .mockResolvedValueOnce({ ...draft, version: 5, wizard: { issueName: "C" } });
    const { result, rerender } = renderHook(({ wizard }) => useIssueDraftAutosave(draft, wizard), {
      initialProps: { wizard: { issueName: "A" } },
    });
    const stateB = { issueName: "B" };

    await act(async () => {
      await expect(result.current.flush(stateB)).rejects.toThrow("Response lost");
    });
    rerender({ wizard: { issueName: "C" } });
    await act(async () => { await result.current.flush({ issueName: "C" }); });

    expect(updateIssueDraft).toHaveBeenCalledTimes(3);
    expect(updateIssueDraft.mock.calls[0][1]).toEqual(updateIssueDraft.mock.calls[1][1]);
    expect(updateIssueDraft.mock.calls[2][1].wizard).toEqual({ issueName: "C" });
    expect(updateIssueDraft.mock.calls[2][1].version).toBe(4);
    expect(result.current.status.kind).toBe("saved");
  });

  it("waits for the active write before discarding and uses its returned version", async () => {
    vi.useFakeTimers();
    updateIssueDraft.mockReset();
    discardIssueDraft.mockReset().mockResolvedValue(null);
    const firstWrite = deferred();
    updateIssueDraft.mockReturnValueOnce(firstWrite.promise);
    const { result, rerender } = renderHook(({ wizard }) => useIssueDraftAutosave(draft, wizard), {
      initialProps: { wizard: { issueName: "A" } },
    });

    rerender({ wizard: { issueName: "B" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    const discard = result.current.discard();
    expect(discardIssueDraft).not.toHaveBeenCalled();

    await act(async () => {
      firstWrite.resolve({ ...draft, version: 4, wizard: { issueName: "B" } });
      await discard;
    });
    expect(discardIssueDraft).toHaveBeenCalledWith(expect.objectContaining({ version: 4 }));
  });

  it("retries an uncertain in-flight write before discarding the draft", async () => {
    updateIssueDraft.mockReset();
    discardIssueDraft.mockReset().mockResolvedValue(null);
    updateIssueDraft
      .mockRejectedValueOnce(new Error("Response lost"))
      .mockResolvedValueOnce({ ...draft, version: 4, wizard: { issueName: "B" } });
    const { result } = renderHook(() => useIssueDraftAutosave(draft, { issueName: "A" }));

    await act(async () => {
      await expect(result.current.flush({ issueName: "B" })).rejects.toThrow("Response lost");
    });
    await act(async () => { await result.current.discard(); });

    expect(updateIssueDraft.mock.calls[0][1]).toEqual(updateIssueDraft.mock.calls[1][1]);
    expect(discardIssueDraft).toHaveBeenCalledWith(expect.objectContaining({ version: 4 }));
  });

  it("treats a lost discard response as complete only after reading its discarded state", async () => {
    updateIssueDraft.mockReset();
    discardIssueDraft.mockReset().mockRejectedValueOnce(new Error("Response lost"));
    getIssueDraft.mockReset().mockResolvedValue({ ...draft, state: "discarded", wizard: {}, gis: {} });
    const { result } = renderHook(() => useIssueDraftAutosave(draft, {}));

    await act(async () => {
      await expect(result.current.discard()).resolves.toMatchObject({ state: "discarded" });
    });
    expect(getIssueDraft).toHaveBeenCalledWith(draft.id);
  });

  it("keeps the discard available after a confirmed server-side failure", async () => {
    updateIssueDraft.mockReset();
    discardIssueDraft.mockReset()
      .mockRejectedValueOnce(new Error("Connection interrupted"))
      .mockResolvedValueOnce(null);
    getIssueDraft.mockReset().mockResolvedValueOnce({ ...draft, state: "active" });
    const { result } = renderHook(() => useIssueDraftAutosave(draft, {}));

    await act(async () => {
      await expect(result.current.discard()).rejects.toThrow("Connection interrupted");
    });
    expect(result.current.status.kind).toBe("error");
    await act(async () => { await result.current.discard(); });
    expect(discardIssueDraft).toHaveBeenCalledTimes(2);
  });

  it("saves the exact current wizard and submission before finalization", async () => {
    const submission = { issueName: "Final", criteria: [] };
    updateIssueDraft.mockReset().mockResolvedValue({
      ...draft, version: 4, wizard: { issueName: "Final" }, submission,
    });
    const { result } = renderHook(() => useIssueDraftAutosave(draft, { issueName: "Final" }));

    await act(async () => { await result.current.flush({ issueName: "Final" }, submission); });

    expect(updateIssueDraft).toHaveBeenCalledTimes(1);
    expect(updateIssueDraft.mock.calls[0][1]).toMatchObject({
      wizard: { issueName: "Final" },
      submission,
    });
  });
});
