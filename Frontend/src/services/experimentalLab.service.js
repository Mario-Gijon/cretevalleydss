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

// Requests carry only the official token and user-selected weights or criterion.
export const experimentalLabClient = Object.freeze({
  preview: (issueId, base, input, signal) => request(`${path(issueId)}/preview`,
    { ...jsonRequest("POST", { base: token(base), input: inputDto(input) }), signal }),
  sensitivity: (issueId, base, criterionId) => request(`${path(issueId)}/sensitivity`,
    jsonRequest("POST", { base: token(base), criterionId })),
  read: (issueId) => request(path(issueId), { method: "GET" }),
  run: (issueId, base, input) => request(`${path(issueId)}/run`,
    jsonRequest("POST", { base: token(base), input: inputDto(input) })),
});
