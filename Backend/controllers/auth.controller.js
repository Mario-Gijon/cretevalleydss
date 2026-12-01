import jwt from "jsonwebtoken";
import {
  confirmAuthenticatedEmailChange as confirmAuthenticatedEmailChangeUseCase,
  confirmSignupAccount,
  deleteAuthenticatedAccount,
  getAuthenticatedUserProfilePayload,
  loginUser as loginUserUseCase,
  revokeAllAuthenticatedSessions,
  requestAuthenticatedEmailChange,
  signupAccount,
  updateAuthenticatedName,
  updateAuthenticatedPassword,
  updateAuthenticatedUniversity,
} from "../modules/auth/index.js";
import { sendSuccess } from "../utils/common/responses.js";
import {
  clearGisAccessCookie,
  clearRefreshTokenCookie,
  REFRESH_TOKEN_COOKIE_NAME,
  setGisAccessCookie,
  setRefreshTokenCookie,
} from "../services/token.service.js";
import { createAuthenticatedSession, revokeAuthSession } from "../services/authSession.service.js";

const STATUS_COOKIE_OPTIONS = {
  secure: false,
  sameSite: "strict",
  maxAge: 30000,
};

const setStatusCookie = (res, name, value) => {
  res.cookie(name, value, STATUS_COOKIE_OPTIONS);
};

const redirectToFrontend = (res) => {
  return res.redirect(`${process.env.ORIGIN_FRONT}/`);
};

export const loginUser = async (req, res) => {
  const result = await loginUserUseCase({
    email: req.body?.email,
    password: req.body?.password,
  });

  const issued = await createAuthenticatedSession({
    userId: result.userId,
    role: result.role,
    authVersion: result.authVersion,
  });
  setRefreshTokenCookie(res, issued.refreshToken, issued.refreshExpiresAt);
  setGisAccessCookie(res, issued.accessToken, issued.accessExpiresIn);

  return sendSuccess(
    res,
    result.message,
    {
      userId: result.userId,
      token: issued.accessToken,
      expiresIn: issued.accessExpiresIn,
      role: result.role,
      isAdmin: result.isAdmin,
    },
    200
  );
};

const verifiedSessionClaims = (token, secret) => {
  if (!token || !secret) return null;
  try {
    const claims = jwt.verify(token, secret);
    return claims?.uid && claims?.sid ? claims : null;
  } catch {
    return null;
  }
};

export const logout = async (req, res) => {
  const claimsList = [
    verifiedSessionClaims(req.cookies?.dssAccessToken, process.env.JWT_SECRET),
    verifiedSessionClaims(req.cookies?.[REFRESH_TOKEN_COOKIE_NAME], process.env.JWT_REFRESH),
  ].filter(Boolean);
  const uniqueSessions = new Map(
    claimsList.map((claims) => [`${claims.uid}:${claims.sid}`, claims])
  );
  for (const claims of uniqueSessions.values()) {
    await revokeAuthSession({ userId: claims.uid, sessionId: claims.sid, reason: "logout" });
  }
  clearRefreshTokenCookie(res);
  clearGisAccessCookie(res);

  return sendSuccess(res, "Logged out successfully", null, 200);
};

export const logoutAll = async (req, res) => {
  await revokeAllAuthenticatedSessions({ userId: req.uid });
  clearRefreshTokenCookie(res);
  clearGisAccessCookie(res);
  return sendSuccess(res, "All sessions revoked successfully", null, 200);
};

export const updatePassword = async (req, res) => {
  return updateAuthenticatedPassword({
    userId: req.uid,
    newPassword: req.body?.newPassword,
    repeatNewPassword: req.body?.repeatNewPassword,
    beforeSessionCleanup: (result) =>
      sendSuccess(res, result.message, null, 200),
  });
};

export const modifyUniversity = async (req, res) => {
  return updateAuthenticatedUniversity({
    userId: req.uid,
    newUniversity: req.body?.newUniversity,
    beforeSessionCleanup: (result) =>
      sendSuccess(res, result.message, null, 200),
  });
};

export const modifyName = async (req, res) => {
  return updateAuthenticatedName({
    userId: req.uid,
    newName: req.body?.newName,
    beforeSessionCleanup: (result) =>
      sendSuccess(res, result.message, null, 200),
  });
};

export const infoUser = async (req, res) => {
  const profile = await getAuthenticatedUserProfilePayload({
    userId: req.uid,
  });

  res.set("Cache-Control", "no-store");
  return sendSuccess(
    res,
    "User data fetched successfully",
    {
      user: profile,
      userId: String(req.uid),
    },
    200
  );
};

export const modifyEmail = async (req, res) => {
  return requestAuthenticatedEmailChange({
    userId: req.uid,
    newEmail: req.body?.newEmail,
    beforeSessionCleanup: (result) =>
      sendSuccess(res, result.message, null, 200),
  });
};

export const confirmEmailChange = async (req, res) => {
  return confirmAuthenticatedEmailChangeUseCase({
    token: req.params?.token,
    beforeSessionCleanup: () => {
      setStatusCookie(res, "emailChangeStatus", "verified");
      return redirectToFrontend(res);
    },
    onErrorBeforeSessionCleanup: (error) => {
      const status = [400, 404, 409].includes(
        error?.statusCode ?? error?.status
      )
        ? "verification_failed"
        : "error";

      setStatusCookie(res, "emailChangeStatus", status);
      return redirectToFrontend(res);
    },
  });
};

export const signupUser = async (req, res) => {
  return signupAccount({
    payload: req.body,
    beforeSessionCleanup: (result) =>
      sendSuccess(res, result.message, null, 201),
  });
};

export const accountConfirm = async (req, res) => {
  return confirmSignupAccount({
    token: req.params?.token,
    beforeSessionCleanup: () => {
      setStatusCookie(res, "accountStatus", "verified");
      return redirectToFrontend(res);
    },
    onErrorBeforeSessionCleanup: (error) => {
      const status = [400, 404].includes(error?.statusCode ?? error?.status)
        ? "verification_failed"
        : "error";

      setStatusCookie(res, "accountStatus", status);
      return redirectToFrontend(res);
    },
  });
};

export const deleteAccount = async (req, res) => {
  return deleteAuthenticatedAccount({
    userId: req.uid,
    beforeSessionCleanup: (result) =>
      sendSuccess(res, result.message, null, 200),
  });
};
