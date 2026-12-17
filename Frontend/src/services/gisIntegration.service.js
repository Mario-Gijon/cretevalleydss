import { configuredGisUrl, validateGisLoginReturn } from "../features/auth/logic/gisLoginReturn";
import { authFetch } from "../utils/authFetch";

const API = import.meta.env.VITE_API_BACK;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATE_RE = /^[A-Za-z0-9_-]{32,128}$/;

export const isGisIntegrationEnabled = () => import.meta.env.VITE_GIS_INTEGRATION_ENABLED === "true";
export const isGisHandoffAvailable = () => isGisIntegrationEnabled() && Boolean(configuredGisUrl());

export function openGisDraftUrl(id) {
  if (!isGisIntegrationEnabled()) return null;
  const destination = configuredGisUrl();
  if (!destination || !UUID_RE.test(id || "")) return null;
  destination.searchParams.set("dss_draft_id", id);
  return validateGisLoginReturn(destination.toString(), configuredGisUrl());
}

export const getIndependentGisUrl = () => isGisIntegrationEnabled() ? configuredGisUrl()?.toString() ?? null : null;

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
  if (!isGisHandoffAvailable()) throw new Error("The GIS integration is not configured.");
  if (!UUID_RE.test(draftContextId || "")) throw new Error("The draft context is invalid.");
  const configuredUrl = configuredGisUrl();
  if (!configuredUrl) throw new Error("The GIS integration is not configured.");
  const data = await request("start", { draftContextId });
  const destination = validateGisLoginReturn(data?.url, configuredUrl);
  if (!destination || !new URL(destination).searchParams.has("dss_state")) {
    throw new Error("The GIS service returned an invalid local destination.");
  }
  return destination;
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
