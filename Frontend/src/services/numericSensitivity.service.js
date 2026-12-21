import { authFetch } from "../utils/authFetch";
import { API, requestJson } from "./httpRequest.service.js";

export function readNumericSensitivity(model, issueId, { criterionId, executionAttemptId, snapshotHash }, signal) {
  if (!["edas", "aras", "waspas", "marcos"].includes(model)) throw new TypeError("Unsupported model.");
  if (!/^[a-f\d]{24}$/i.test(issueId)) throw new TypeError("Invalid issue ID.");
  const query = new URLSearchParams({ criterionId, executionAttemptId });
  if (snapshotHash) query.set("snapshotHash", snapshotHash);
  return requestJson(`${API}/issues/finished/${issueId}/${model}/weight-sensitivity?${query}`,
    { method: "GET", signal }, { fetcher: authFetch, fallbackMessage: `${model.toUpperCase()} sensitivity is unavailable.` });
}
