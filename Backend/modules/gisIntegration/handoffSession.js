export const sessions = new Map();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATE_RE = /^[A-Za-z0-9_-]{32,128}$/;

export const integrationEnabled = () =>
  process.env.NODE_ENV === "development" && process.env.GIS_INTEGRATION_ENABLED === "true";

export const pruneSessions = () => {
  const now = Date.now();
  for (const [key, value] of sessions) {
    if (value.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size > 100) sessions.delete(sessions.keys().next().value);
};

export const readSession = (userId, body) => {
  const state = typeof body?.state === "string" ? body.state : "";
  const draftContextId = typeof body?.draftContextId === "string" ? body.draftContextId : "";
  if (!STATE_RE.test(state) || !UUID_RE.test(draftContextId)) return { error: "invalid" };
  pruneSessions();
  const session = sessions.get(state);
  if (!session) return { error: "expired" };
  if (session.userId !== String(userId) || session.draftContextId !== draftContextId) return { error: "context" };
  return { state, session };
};

export function isCurrentHandoff(state, userId) {
  if (!integrationEnabled() || typeof state !== "string" || !STATE_RE.test(state)) return false;
  pruneSessions();
  return sessions.get(state)?.userId === String(userId);
}
