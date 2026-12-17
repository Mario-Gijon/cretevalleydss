import { randomBytes } from "node:crypto";
import { integrationEnabled, isCurrentHandoff, pruneSessions, readSession, sessions } from "../modules/gisIntegration/handoffSession.js";
import { buildGisPublicationPreview, fetchGisPublication } from "../modules/gisIntegration/gisPublicationClient.js";

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const fail = (res, status, code, message) => res.status(status).json({
  success: false,
  message,
  data: null,
  error: { code, field: null, details: null },
});

const configuredGisFrontendUrl = () => {
  try {
    const url = new URL(process.env.GIS_FRONTEND_URL || "");
    const localHttp = process.env.NODE_ENV === "development" && url.protocol === "http:"
      && ["localhost", "127.0.0.1"].includes(url.hostname) && url.pathname === "/";
    const publicHttps = url.protocol === "https:" && /^\/(?:[A-Za-z0-9._~-]+\/)*$/.test(url.pathname);
    if ((!localHttp && !publicHttps) || url.username || url.password || url.search || url.hash) return null;
    return url;
  } catch {
    return null;
  }
};

const getPublicationPreview = async (publicationId, actorUserId) => buildGisPublicationPreview(
  await fetchGisPublication(publicationId, actorUserId)
);

const replyWithPreview = async (req, res, { consume = false } = {}) => {
  if (!integrationEnabled()) return fail(res, 404, "GIS_INTEGRATION_DISABLED", "GIS integration is disabled.");
  const result = readSession(req.uid, req.body);
  if (result.error === "invalid") return fail(res, 400, "INVALID_CONTEXT", "The GIS return context is invalid.");
  if (result.error === "expired") return fail(res, 410, "INTEGRATION_EXPIRED", "The GIS return context expired. Start the handoff again.");
  if (result.error === "context") return fail(res, 403, "INTEGRATION_CONTEXT_MISMATCH", "This GIS return belongs to another user or draft.");
  const publicationId = typeof req.body?.publicationId === "string" ? req.body.publicationId : "";
  if (!UUID_RE.test(publicationId)) return fail(res, 400, "INVALID_PUBLICATION_ID", "The GIS publication reference is invalid.");
  if (result.session.busy) return fail(res, 409, "INTEGRATION_BUSY", "This GIS return is already being checked.");
  if (result.session.publicationId && result.session.publicationId !== publicationId) {
    return fail(res, 409, "PUBLICATION_MISMATCH", "The publication does not match this GIS return.");
  }
  if (consume && result.session.publicationId !== publicationId) {
    return fail(res, 409, "PUBLICATION_NOT_PREVIEWED", "Review the GIS publication before confirming it.");
  }
  result.session.busy = true;
  try {
    const preview = await getPublicationPreview(publicationId, req.uid);
    result.session.publicationId = publicationId;
    if (consume) sessions.delete(result.state);
    return res.status(200).json({ success: true, message: null, data: preview, error: null });
  } catch (error) {
    if (error?.code === "PUBLICATION_NOT_FOUND") return fail(res, 404, error.code, "That GIS publication could not be found.");
    if (error?.code === "PUBLICATION_INVALID") return fail(res, 422, error.code, error.message);
    if (error?.code === "PUBLICATION_TOO_LARGE") return fail(res, 502, error.code, "The GIS publication response exceeds the configured 6 MiB limit.");
    return fail(res, 502, error?.code || "GIS_UNAVAILABLE", "The GIS service is unavailable. The draft has not been changed.");
  } finally {
    result.session.busy = false;
  }
};

export const startGisHandoff = (req, res) => {
  if (!integrationEnabled()) return fail(res, 404, "GIS_INTEGRATION_DISABLED", "GIS integration is disabled.");
  const draftContextId = typeof req.body?.draftContextId === "string" ? req.body.draftContextId : "";
  if (!UUID_RE.test(draftContextId)) return fail(res, 400, "INVALID_CONTEXT", "A valid draft context is required.");
  const gisUrl = configuredGisFrontendUrl();
  if (!gisUrl) return fail(res, 503, "GIS_FRONTEND_NOT_CONFIGURED", "The GIS frontend URL is not configured.");
  pruneSessions();
  const state = randomBytes(32).toString("base64url");
  sessions.set(state, {
    userId: String(req.uid),
    draftContextId,
    createdAt: Date.now(),
    expiresAt: Date.now() + SESSION_TTL_MS,
    publicationId: null,
    busy: false,
  });
  gisUrl.searchParams.set("dss_state", state);
  return res.status(201).json({ success: true, message: null, data: { url: gisUrl.toString() }, error: null });
};

export const previewGisHandoff = (req, res) => replyWithPreview(req, res);
export const confirmGisHandoff = (req, res) => replyWithPreview(req, res, { consume: true });
export const cancelGisHandoff = (req, res) => {
  if (!integrationEnabled()) return fail(res, 404, "GIS_INTEGRATION_DISABLED", "GIS integration is disabled.");
  const result = readSession(req.uid, req.body);
  if (result.error === "invalid") return fail(res, 400, "INVALID_CONTEXT", "The GIS return context is invalid.");
  if (result.error === "expired") return fail(res, 410, "INTEGRATION_EXPIRED", "The GIS return context expired.");
  if (result.error === "context") return fail(res, 403, "INTEGRATION_CONTEXT_MISMATCH", "This GIS return belongs to another user or draft.");
  sessions.delete(result.state);
  return res.status(200).json({ success: true, message: null, data: { cancelled: true }, error: null });
};

export function checkGisHandoff(req, res) {
  res.set("Cache-Control", "no-store");
  if (!isCurrentHandoff(req.body?.state, req.uid)) {
    return fail(res, 404, "GIS_HANDOFF_UNAVAILABLE", "The GIS handoff is not available.");
  }
  return res.status(204).end();
}
