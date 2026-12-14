import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useIssueDraftAutosave } from "../../../src/features/createIssue/hooks/useIssueDraftAutosave";
import { updateIssueDraft } from "../../../src/services/issueDraft.service";

vi.mock("../../../src/services/issueDraft.service", () => ({
  startIssueDraft: vi.fn(),
  updateIssueDraft: vi.fn(),
  discardIssueDraft: vi.fn(),
}));

const draft = { id: crypto.randomUUID(), version: 3, wizard: {} };

describe("shared draft autosave", () => {
  afterEach(() => vi.useRealTimers());

  it("retries an uncertain update with the same operation before navigation", async () => {
    updateIssueDraft.mockReset();
    updateIssueDraft.mockRejectedValueOnce(new Error("Connection interrupted"));
    updateIssueDraft.mockResolvedValueOnce({ ...draft, version: 4 });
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
    updateIssueDraft.mockReset();
    updateIssueDraft.mockRejectedValueOnce(Object.assign(new Error("Another tab saved"), { code: "DRAFT_CONFLICT" }));
    const { result } = renderHook(() => useIssueDraftAutosave(draft, {}));

    await act(async () => {
      await expect(result.current.flush({ issueName: "Stale edit" })).rejects.toThrow("Another tab saved");
    });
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
    updateIssueDraft.mockResolvedValue({ ...draft, version: 4 });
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
    updateIssueDraft.mockResolvedValue({ ...draft, version: 4 });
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
});
