import { authFetch } from "../utils/authFetch";

const API = import.meta.env.VITE_API_BACK;
const LOCAL_GIS_URL = import.meta.env.VITE_GIS_INTEGRATION_URL;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATE_RE = /^[A-Za-z0-9_-]{32,128}$/;

const configuredGisUrl = () => {
  if (!import.meta.env.DEV || !LOCAL_GIS_URL) return null;
  try {
    const url = new URL(LOCAL_GIS_URL);
    if (url.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(url.hostname)
      || url.pathname !== "/" || url.username || url.password
      || url.search || url.hash) return null;
    return url;
  } catch {
    return null;
  }
};

export const isGisHandoffAvailable = () => Boolean(configuredGisUrl());

export const getIndependentGisUrl = () => configuredGisUrl()?.toString() ?? null;

async function request(path, body) {
  const response = await authFetch(`${API}/gis-integration/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let payload = null;
  try { payload = await response.json(); } catch { /* handled below */ }
  if (!response.ok || payload?.success !== true) {
    const error = new Error(payload?.message || "The GIS handoff could not be completed.");
    error.code = payload?.error?.code || "GIS_HANDOFF_ERROR";
    error.status = response.status;
    throw error;
  }
  return payload.data;
}

export async function startGisHandoff(draftContextId) {
  if (!UUID_RE.test(draftContextId || "")) throw new Error("The draft context is invalid.");
  const configuredUrl = configuredGisUrl();
  if (!configuredUrl) throw new Error("The local GIS integration is not configured.");
  const data = await request("start", { draftContextId });
  const destination = new URL(data?.url || "");
  const state = destination.searchParams.get("dss_state");
  if (destination.origin !== configuredUrl.origin || destination.pathname !== configuredUrl.pathname
    || destination.username || destination.password || destination.hash || !STATE_RE.test(state || "")) {
    throw new Error("The GIS service returned an invalid local destination.");
  }
  return destination.toString();
}

function validateReturnContext(state, draftContextId, publicationId) {
  if (!STATE_RE.test(state || "") || !UUID_RE.test(draftContextId || "") || !UUID_RE.test(publicationId || "")) {
    throw new Error("The GIS return context is invalid or incomplete.");
  }
  return { state, draftContextId, publicationId };
}

export function getGisPublicationPreview(state, draftContextId, publicationId) {
  return request("preview", validateReturnContext(state, draftContextId, publicationId));
}

export function confirmGisPublication(state, draftContextId, publicationId) {
  return request("confirm", validateReturnContext(state, draftContextId, publicationId));
}

export function cancelGisHandoff(state, draftContextId) {
  if (!STATE_RE.test(state || "") || !UUID_RE.test(draftContextId || "")) {
    throw new Error("The GIS return context is invalid.");
  }
  return request("cancel", { state, draftContextId });
}
