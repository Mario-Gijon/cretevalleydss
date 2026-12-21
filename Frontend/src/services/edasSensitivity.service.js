import { authFetch } from "../utils/authFetch";
import { API, requestJson } from "./httpRequest.service.js";

export function readEdasSensitivity(issueId, { criterionId, executionAttemptId, snapshotHash }, signal) {
  if (!/^[a-f\d]{24}$/i.test(issueId)) throw new TypeError("Invalid issue ID.");
  const query = new URLSearchParams({ criterionId, executionAttemptId });
  if (snapshotHash) query.set("snapshotHash", snapshotHash);
  return requestJson(`${API}/issues/finished/${issueId}/edas/weight-sensitivity?${query}`,
    { method: "GET", signal }, { fetcher: authFetch, fallbackMessage: "EDAS sensitivity is unavailable." });
}
