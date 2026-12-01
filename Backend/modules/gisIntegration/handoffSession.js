export const sessions = new Map();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATE_RE = /^[A-Za-z0-9_-]{32,128}$/;

export const integrationEnabled = () =>
  process.env.NODE_ENV === "development" && process.env.GIS_INTEGRATION_ENABLED === "true";

export const fail = (res, status, code, message) => res.status(status).json({
  success: false,
  message,
  data: null,
  error: { code, field: null, details: null },
});

export const pruneSessions = () => {
  const now = Date.now();
  for (const [key, value] of sessions) {
    if (value.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size > 100) sessions.delete(sessions.keys().next().value);
};

export const readSession = (req, body) => {
  const state = typeof body?.state === "string" ? body.state : "";
  const draftContextId = typeof body?.draftContextId === "string" ? body.draftContextId : "";
  if (!STATE_RE.test(state) || !UUID_RE.test(draftContextId)) return { error: "invalid" };
  pruneSessions();
  const session = sessions.get(state);
  if (!session) return { error: "expired" };
  if (session.userId !== String(req.uid) || session.draftContextId !== draftContextId) return { error: "context" };
  return { state, session };
};

// The GIS browser can validate the handoff but does not receive draft data or its ID.
export function checkGisHandoff(req, res) {
  res.set("Cache-Control", "no-store");
  if (!integrationEnabled() || typeof req.body?.state !== "string" || !STATE_RE.test(req.body.state)) {
    return fail(res, 404, "GIS_HANDOFF_UNAVAILABLE", "The GIS handoff is not available.");
  }
  pruneSessions();
  const handoff = sessions.get(req.body.state);
  if (!handoff || handoff.userId !== String(req.uid)) {
    return fail(res, 404, "GIS_HANDOFF_UNAVAILABLE", "The GIS handoff is not available.");
  }
  return res.status(204).end();
}
