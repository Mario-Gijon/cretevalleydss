import { describe, expect, it, vi } from "vitest";
import { readNumericSensitivity } from "../../../../../src/services/numericSensitivity.service.js";

const transport = vi.hoisted(() => ({ request: vi.fn(), auth: vi.fn() }));
vi.mock("../../../../../src/services/httpRequest.service.js", () => ({ API: "/api", requestJson: transport.request }));
vi.mock("../../../../../src/utils/authFetch", () => ({ authFetch: transport.auth }));

describe("MARCOS sensitivity transport", () => {
  it("uses the existing exact GET with only the criterion and snapshot identifiers", () => {
    const signal = new AbortController().signal;
    readNumericSensitivity("marcos", "1".repeat(24), {
      criterionId: "cost / 1", executionAttemptId: "a".repeat(24), snapshotHash: "b".repeat(64),
    }, signal);
    const query = new URLSearchParams({ criterionId: "cost / 1", executionAttemptId: "a".repeat(24), snapshotHash: "b".repeat(64) });
    expect(transport.request).toHaveBeenCalledWith(
      `/api/issues/finished/${"1".repeat(24)}/marcos/weight-sensitivity?${query}`,
      { method: "GET", signal }, { fetcher: transport.auth, fallbackMessage: "MARCOS sensitivity is unavailable." });
  });
});
