import { authFetch } from "../utils/authFetch";
import { API, jsonRequest, requestJson } from "./httpRequest.service.js";

function path(issueId) {
  if (typeof issueId !== "string" || !/^[a-f\d]{24}$/i.test(issueId)) throw new TypeError("Invalid issue ID.");
  return `${API}/issues/finished/${issueId}/experimental-lab`;
}

function token(base) {
  const { version, stageResultId, executionAttemptId, modelId, snapshotHash } = base || {};
  return { version, stageResultId, executionAttemptId, modelId, snapshotHash };
}

function inputDto(input) {
  if (Array.isArray(input?.weights)) {
    return { weights: input.weights.map(({ criterionId, weight }) => ({ criterionId, weight })) };
  }
  return { criterionId: input?.criterionId, weight: input?.weight };
}

const request = (url, options) => requestJson(url, options, {
  fetcher: authFetch, fallbackMessage: "Experimental Lab request failed.",
});

// The public client exposes only the two supported operations.
export const experimentalLabClient = Object.freeze({
  read: (issueId) => request(path(issueId), { method: "GET" }),
  run: (issueId, base, input) => request(`${path(issueId)}/run`,
    jsonRequest("POST", { base: token(base), input: inputDto(input) })),
});
