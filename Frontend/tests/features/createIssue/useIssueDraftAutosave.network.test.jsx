import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { useIssueDraftAutosave } from "../../../src/features/createIssue/hooks/useIssueDraftAutosave.js";
import { server } from "../../mocks/server.js";

const DRAFT_ID = "7b0c39a2-0187-4e8d-a3cd-39ca8dbbf941";
const DRAFT_URL = `http://localhost:4010/auth/gis/drafts/${DRAFT_ID}`;
const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

describe("Create Issue draft autosave network requests", () => {
  it("skips step-only navigation and coalesces consecutive Issue edits", async () => {
    const requests = [];
    server.use(http.patch(DRAFT_URL, async ({ request }) => {
      const body = await request.json();
      requests.push({ method: request.method, body });
      return HttpResponse.json({
        success: true,
        data: { id: DRAFT_ID, version: 4, wizard: body.wizard, gis: {}, state: "active" },
      });
    }));

    const draft = { id: DRAFT_ID, version: 3, wizard: { issueName: "Initial" } };
    const { rerender, unmount } = renderHook(
      ({ wizard }) => useIssueDraftAutosave(draft, wizard),
      { initialProps: { wizard: { activeStep: 0, issueName: "Initial" } } },
    );

    rerender({ wizard: { activeStep: 3, issueName: "Initial" } });
    await act(async () => { await wait(1300); });
    expect(requests).toHaveLength(0);

    rerender({ wizard: { activeStep: 3, issueName: "First edit" } });
    await act(async () => { await wait(800); });
    rerender({ wizard: { activeStep: 4, issueName: "Final edit" } });
    await act(async () => { await wait(1300); });

    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe("PATCH");
    expect(requests[0].body.wizard).toMatchObject({ activeStep: 4, issueName: "Final edit" });
    unmount();
  });

  it("leaves the server at the last confirmed state after an in-flight edit is reverted", async () => {
    let serverDraft = { id: DRAFT_ID, version: 3, wizard: { issueName: "A" } };
    const requests = [];
    let releaseFirstWrite;
    server.use(http.patch(DRAFT_URL, async ({ request }) => {
      const body = await request.json();
      requests.push(body);
      if (requests.length === 1) {
        await new Promise((resolve) => { releaseFirstWrite = resolve; });
      }
      if (body.version !== serverDraft.version) {
        return HttpResponse.json({ success: false, error: { code: "DRAFT_CONFLICT" } }, { status: 409 });
      }
      serverDraft = { ...serverDraft, version: serverDraft.version + 1, wizard: body.wizard };
      return HttpResponse.json({ success: true, data: { ...serverDraft, gis: {}, state: "active" } });
    }));

    const draft = { id: DRAFT_ID, version: 3, wizard: { issueName: "A" } };
    const { result, rerender, unmount } = renderHook(
      ({ wizard }) => useIssueDraftAutosave(draft, wizard),
      { initialProps: { wizard: { activeStep: 0, issueName: "A" } } },
    );

    rerender({ wizard: { activeStep: 0, issueName: "B" } });
    await act(async () => { await wait(1250); });
    await waitFor(() => expect(requests).toHaveLength(1));
    rerender({ wizard: { activeStep: 1, issueName: "A" } });
    let finalSync;
    act(() => { finalSync = result.current.flush({ activeStep: 1, issueName: "A" }); });

    await act(async () => {
      releaseFirstWrite();
      await finalSync;
    });

    expect(requests).toHaveLength(2);
    expect(requests.map((request) => request.wizard.issueName)).toEqual(["B", "A"]);
    expect(serverDraft).toMatchObject({ version: 5, wizard: { issueName: "A" } });
    expect(result.current.status.kind).toBe("saved");
    unmount();
  });

  it("retries a committed write with the same operation after its response is lost", async () => {
    let serverDraft = {
      id: DRAFT_ID,
      version: 3,
      wizard: { issueName: "A" },
      lastOperation: null,
    };
    const requests = [];
    server.use(http.patch(DRAFT_URL, async ({ request }) => {
      const body = await request.json();
      requests.push(body);
      if (serverDraft.lastOperation === body.operationId) {
        return HttpResponse.json({
          success: true,
          data: { id: DRAFT_ID, version: serverDraft.version, wizard: serverDraft.wizard, gis: {}, state: "active" },
        });
      }
      if (body.version !== serverDraft.version) {
        return HttpResponse.json({ success: false, error: { code: "DRAFT_CONFLICT" } }, { status: 409 });
      }
      serverDraft = {
        ...serverDraft,
        version: serverDraft.version + 1,
        wizard: body.wizard,
        lastOperation: body.operationId,
      };
      if (requests.length === 1) return HttpResponse.error();
      return HttpResponse.json({
        success: true,
        data: { id: DRAFT_ID, version: serverDraft.version, wizard: serverDraft.wizard, gis: {}, state: "active" },
      });
    }));

    const draft = { id: DRAFT_ID, version: 3, wizard: { issueName: "A" } };
    const { result } = renderHook(() => useIssueDraftAutosave(draft, { issueName: "A" }));
    const target = { issueName: "B" };

    await act(async () => { await expect(result.current.flush(target)).rejects.toThrow(); });
    await act(async () => { await result.current.flush(target); });

    expect(requests).toHaveLength(2);
    expect(requests[0]).toEqual(requests[1]);
    expect(serverDraft).toMatchObject({ version: 4, wizard: target });
  });
});
