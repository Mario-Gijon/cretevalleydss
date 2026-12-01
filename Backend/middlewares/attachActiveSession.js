import { findActiveAuthenticatedSession } from "../services/authSession.service.js";
import { createUnauthorizedError } from "../utils/common/errors.js";

export const attachActiveSession = async (req, claims) => {
  const uid = String(claims?.uid ?? "");
  const sid = String(claims?.sid ?? "");
  const authVersion = Number(claims?.av);
  if (!uid || !sid || !Number.isInteger(authVersion) || authVersion < 0) {
    throw createUnauthorizedError("Authentication session is invalid.", {
      code: "AUTH_SESSION_INVALID",
    });
  }

  const identity = await findActiveAuthenticatedSession({
    userId: uid,
    sessionId: sid,
    authVersion,
  });
  if (!identity) {
    throw createUnauthorizedError("Authentication session is no longer active.", {
      code: "AUTH_SESSION_REVOKED",
    });
  }

  req.uid = identity.userId;
  req.sid = identity.sessionId;
  req.authVersion = identity.authVersion;
  req.role = identity.role;
  return identity;
};
