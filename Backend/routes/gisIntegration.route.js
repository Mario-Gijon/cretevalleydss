import { randomBytes } from "node:crypto";
import { Router } from "express";
import { requireToken } from "../middlewares/requireToken.js";

const router = Router();
const sessions = new Map();
const SESSION_TTL_MS = 15 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATE_RE = /^[A-Za-z0-9_-]{32,128}$/;

router.use(requireToken);

const integrationEnabled = () =>
  process.env.NODE_ENV === "development" && process.env.GIS_INTEGRATION_ENABLED === "true";

const fail = (res, status, code, message) => res.status(status).json({
  success: false,
  message,
  data: null,
  error: { code, field: null, details: null },
});

const localFrontendUrl = () => {
  try {
    const url = new URL(process.env.GIS_FRONTEND_URL || "");
    if (url.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(url.hostname)
      || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    return url;
  } catch {
    return null;
  }
};

const gisServiceUrl = () => {
  try {
    const url = new URL(process.env.GIS_SERVICE_URL || "");
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) return null;
    return url.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
};

const pruneSessions = () => {
  const now = Date.now();
  for (const [key, value] of sessions) {
    if (value.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size > 100) sessions.delete(sessions.keys().next().value);
};

const readSession = (req, body) => {
  const state = typeof body?.state === "string" ? body.state : "";
  const draftContextId = typeof body?.draftContextId === "string" ? body.draftContextId : "";
  if (!STATE_RE.test(state) || !UUID_RE.test(draftContextId)) return { error: "invalid" };
  pruneSessions();
  const session = sessions.get(state);
  if (!session) return { error: "expired" };
  if (session.userId !== String(req.uid) || session.draftContextId !== draftContextId) return { error: "context" };
  return { state, session };
};

const getPublicationPreview = async (publicationId) => {
  const baseUrl = gisServiceUrl();
  if (!baseUrl) {
    const error = new Error("GIS service is not configured.");
    error.code = "GIS_NOT_CONFIGURED";
    throw error;
  }
  const response = await fetch(`${baseUrl}/api/objective-comparison-publications/${publicationId}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) {
    const error = new Error("GIS publication does not exist.");
    error.code = "PUBLICATION_NOT_FOUND";
    throw error;
  }
  if (!response.ok) {
    const error = new Error("GIS service returned an error.");
    error.code = "GIS_UPSTREAM_ERROR";
    throw error;
  }
  const publication = await response.json();
  if (publication?.id !== publicationId || !Array.isArray(publication?.criteria)
    || !Array.isArray(publication?.comparison?.alternatives)) {
    const error = new Error("GIS publication has an unsupported format.");
    error.code = "PUBLICATION_INVALID";
    throw error;
  }
  const criteria = publication.criteria.map((criterion) => ({
    id: String(criterion.id || ""),
    name: String(criterion.name || ""),
    unit: String(criterion.unit || ""),
  })).filter((criterion) => criterion.id && criterion.name);
  const alternatives = publication.comparison.alternatives.map((alternative) => ({
    geometryId: String(alternative.geometry_id || ""),
    name: String(alternative.name || ""),
    geometryType: String(alternative.geometry_type || ""),
    geometryRevision: Number.isInteger(alternative.geometry_revision) ? alternative.geometry_revision : null,
    criteria: criteria.map((criterion) => {
      const cell = (Array.isArray(alternative.cells) ? alternative.cells : [])
        .find((item) => item?.criterion_id === criterion.id);
      return {
        criterionId: criterion.id,
        value: typeof cell?.value === "number" && Number.isFinite(cell.value) ? cell.value : null,
        unit: String(cell?.unit || criterion.unit),
        status: String(cell?.status || "insufficient_data"),
      };
    }),
  })).filter((alternative) => UUID_RE.test(alternative.geometryId) && alternative.name);

  if (criteria.length > 200 || alternatives.length < 1 || alternatives.length > 200) {
    const error = new Error("GIS publication exceeds the supported preview size.");
    error.code = "PUBLICATION_INVALID";
    throw error;
  }
  return {
    id: publication.id,
    createdAt: publication.created_at,
    projectId: publication.source?.project_id || publication.comparison?.project_id || null,
    completeness: publication.completeness || null,
    criteria,
    alternatives,
  };
};

const replyWithPreview = async (req, res, { consume = false } = {}) => {
  if (!integrationEnabled()) return fail(res, 404, "GIS_INTEGRATION_DISABLED", "GIS integration is disabled.");
  const result = readSession(req, req.body);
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
    const preview = await getPublicationPreview(publicationId);
    result.session.publicationId = publicationId;
    if (consume) sessions.delete(result.state);
    return res.status(200).json({ success: true, message: null, data: preview, error: null });
  } catch (error) {
    if (error?.code === "PUBLICATION_NOT_FOUND") return fail(res, 404, error.code, "That GIS publication could not be found.");
    if (error?.code === "PUBLICATION_INVALID") return fail(res, 422, error.code, error.message);
    return fail(res, 502, error?.code || "GIS_UNAVAILABLE", "The GIS service is unavailable. The draft has not been changed.");
  } finally {
    result.session.busy = false;
  }
};

router.post("/start", (req, res) => {
  if (!integrationEnabled()) return fail(res, 404, "GIS_INTEGRATION_DISABLED", "GIS integration is disabled.");
  const draftContextId = typeof req.body?.draftContextId === "string" ? req.body.draftContextId : "";
  if (!UUID_RE.test(draftContextId)) return fail(res, 400, "INVALID_CONTEXT", "A valid draft context is required.");
  const gisUrl = localFrontendUrl();
  if (!gisUrl) return fail(res, 503, "GIS_FRONTEND_NOT_CONFIGURED", "The local GIS frontend URL is not configured.");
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
});

router.post("/preview", (req, res) => replyWithPreview(req, res));
router.post("/confirm", (req, res) => replyWithPreview(req, res, { consume: true }));
router.post("/cancel", (req, res) => {
  if (!integrationEnabled()) return fail(res, 404, "GIS_INTEGRATION_DISABLED", "GIS integration is disabled.");
  const result = readSession(req, req.body);
  if (result.error === "invalid") return fail(res, 400, "INVALID_CONTEXT", "The GIS return context is invalid.");
  if (result.error === "expired") return fail(res, 410, "INTEGRATION_EXPIRED", "The GIS return context expired.");
  if (result.error === "context") return fail(res, 403, "INTEGRATION_CONTEXT_MISMATCH", "This GIS return belongs to another user or draft.");
  sessions.delete(result.state);
  return res.status(200).json({ success: true, message: null, data: { cancelled: true }, error: null });
});

export default router;
