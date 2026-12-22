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

export const waspasExperimentClient = Object.freeze({
  read: (id, signal) => request(`${path(id)}/waspas`, { method: "GET", signal }),
  preview: (id, base, input, signal) => request(`${path(id)}/waspas/preview`,
    { ...jsonRequest("POST", { base: token(base), input }), signal }),
  confirm: (id, base, input, hash, previewToken, signal) => request(`${path(id)}/waspas/confirm`,
    { ...jsonRequest("POST", { base: token(base), input, hash, previewToken }), signal }),
  save: (id, body) => request(`${path(id)}/waspas/scenario`, jsonRequest("POST", body)),
});

// Requests carry only the official token and user-selected weights or criterion.
export const experimentalLabClient = Object.freeze({
  preview: (issueId, base, input, signal) => request(`${path(issueId)}/preview`,
    { ...jsonRequest("POST", { base: token(base), input: inputDto(input) }), signal }),
  sliderCurve: (issueId, base, criterionId, signal) => request(`${path(issueId)}/slider-curve`,
    { ...jsonRequest("POST", { base: token(base), criterionId }), signal }),
  sensitivity: (issueId, base, criterionId) => request(`${path(issueId)}/sensitivity`,
    jsonRequest("POST", { base: token(base), criterionId })),
  read: (issueId) => request(path(issueId), { method: "GET" }),
  run: (issueId, base, input) => request(`${path(issueId)}/run`,
    jsonRequest("POST", { base: token(base), input: inputDto(input) })),
});

// The VIKOR preview is opened explicitly from Analysis. Its save route accepts
// only the server-confirmed strategy, never a browser ranking.
export const vikorStrategyClient = Object.freeze({
  read: (issueId, signal) => request(`${path(issueId)}/vikor`, { method: "GET", signal }),
  readWeights: (issueId, signal) => request(`${path(issueId)}/vikor/weights`, { method: "GET", signal }),
  previewWeights: (issueId, base, input, signal) => request(`${path(issueId)}/vikor/weights-preview`,
    { ...jsonRequest("POST", { base: token(base), input }), signal }),
  weightSensitivity: (issueId, { criterionId, executionAttemptId, snapshotHash }, signal) => {
    const query = new URLSearchParams({ criterionId, executionAttemptId });
    if (snapshotHash) query.set("snapshotHash", snapshotHash);
    return request(`${path(issueId)}/vikor/weight-sensitivity?${query}`, { method: "GET", signal });
  },
  preview: (issueId, base, v, signal) => request(`${path(issueId)}/vikor/preview`,
    { ...jsonRequest("POST", { base: token(base), input: { v } }), signal }),
  save: (issueId, body) => request(`${path(issueId)}/vikor/scenario`, jsonRequest("POST", body)),
});

// Fixed EDAS routes. The server validates the signed preview before saving.
export const edasWeightsClient = Object.freeze({
  read: (id, signal) => request(`${path(id)}/edas`, { method: "GET", signal }),
  preview: (id, base, input, signal) => request(`${path(id)}/edas/preview`,
    { ...jsonRequest("POST", { base: token(base), input: inputDto(input) }), signal }),
  save: (id, body) => request(`${path(id)}/edas/scenario`, jsonRequest("POST", body)),
});

function privateWeightClient(model) {
  return Object.freeze({
    read: (id, signal) => request(`${path(id)}/${model}`, { method: "GET", signal }),
    preview: (id, base, input, signal) => request(`${path(id)}/${model}/preview`,
      { ...jsonRequest("POST", { base: token(base), input: inputDto(input) }), signal }),
    curve: (id, base, criterionId, signal) => request(`${path(id)}/${model}/slider-curve`,
      { ...jsonRequest("POST", { base: token(base), criterionId }), signal }),
    save: (id, body) => request(`${path(id)}/${model}/scenario`, jsonRequest("POST", body)),
  });
}

// The registered clients use fixed server routes.
export const privateWeightClients = Object.freeze({
  edas: Object.freeze({ ...edasWeightsClient,
    curve: (id, base, criterionId, signal) => request(`${path(id)}/edas/slider-curve`,
      { ...jsonRequest("POST", { base: token(base), criterionId }), signal }) }),
  aras: privateWeightClient("aras"), marcos: privateWeightClient("marcos"),
});
