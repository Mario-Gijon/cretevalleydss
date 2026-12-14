import { act, renderHook } from "@testing-library/react";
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
});
