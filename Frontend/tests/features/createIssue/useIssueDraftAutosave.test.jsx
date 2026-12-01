import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useIssueDraftAutosave } from "../../../src/features/createIssue/hooks/useIssueDraftAutosave";
import { updateIssueDraft } from "../../../src/services/issueDraft.service";

vi.mock("../../../src/services/issueDraft.service", () => ({
  startIssueDraft: vi.fn(),
  updateIssueDraft: vi.fn(),
  discardIssueDraft: vi.fn(),
}));

const draft = { id: crypto.randomUUID(), version: 3, wizard: {} };

describe("shared draft autosave", () => {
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
});
