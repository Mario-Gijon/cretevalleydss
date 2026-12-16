import { authFetch } from "../utils/authFetch";
import { API, jsonRequest, safeJson } from "./httpRequest.service.js";

async function draftRequest(path, options) {
  const response = await authFetch(`${API}/auth/gis/drafts/${path}`, { ...options, cache: "no-store" });
  const result = await safeJson(response);
  if (!response.ok || result?.success !== true) {
    const error = new Error(result?.message || "The issue draft is unavailable.");
    error.code = result?.error?.code;
    throw error;
  }
  return result.data;
}

export const getCurrentIssueDraft = (signal) => draftRequest("current", { signal });
export const getIssueDraft = (id, signal) => draftRequest(encodeURIComponent(id), { signal });
export const getIssueDraftObjectiveValues = (id, signal) =>
  draftRequest(`${encodeURIComponent(id)}/objective-values`, { signal });
export const getIssueDraftObjectiveCompatibility = (id, signal) =>
  draftRequest(`${encodeURIComponent(id)}/objective-values?contractVersion=2`, { signal });
export const startIssueDraft = (signal) => draftRequest("current", { ...jsonRequest("POST"), signal });
export const updateIssueDraft = (id, changes, options) =>
  draftRequest(encodeURIComponent(id), { ...jsonRequest("PATCH", changes), ...options });
export const discardIssueDraft = ({ id, version }) =>
  draftRequest(encodeURIComponent(id), jsonRequest("DELETE", { version }));
