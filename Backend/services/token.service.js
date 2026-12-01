import jwt from "jsonwebtoken";
import { createInternalError } from "../utils/common/errors.js";

export const ACCESS_TOKEN_EXPIRES_IN_SECONDS = 60 * 15;
export const REFRESH_TOKEN_EXPIRES_IN_SECONDS = 60 * 60 * 24 * 30;
export const REFRESH_TOKEN_COOKIE_NAME = "refreshToken";
export const GIS_ACCESS_COOKIE_NAME = "dssAccessToken";

const GIS_ACCESS_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
};

const REFRESH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  path: "/",
};

export const setGisAccessCookie = (res, token, expiresIn) => {
  res.cookie(GIS_ACCESS_COOKIE_NAME, token, {
    ...GIS_ACCESS_COOKIE_OPTIONS,
    maxAge: expiresIn * 1000,
  });
};

export const clearGisAccessCookie = (res) => {
  res.clearCookie(GIS_ACCESS_COOKIE_NAME, GIS_ACCESS_COOKIE_OPTIONS);
};

export const setRefreshTokenCookie = (res, token, expiresAt) => {
  const expiry = expiresAt instanceof Date ? expiresAt : new Date(expiresAt);
  res.cookie(REFRESH_TOKEN_COOKIE_NAME, token, {
    ...REFRESH_COOKIE_OPTIONS,
    expires: expiry,
    maxAge: Math.max(0, expiry.getTime() - Date.now()),
  });
};

export const clearRefreshTokenCookie = (res) => {
  res.clearCookie(REFRESH_TOKEN_COOKIE_NAME, REFRESH_COOKIE_OPTIONS);
};

export const generateToken = (uid, role = "user", session = {}) => {
  try {
    const token = jwt.sign(
      {
        uid: String(uid),
        role,
        sid: String(session.sessionId ?? ""),
        av: Number(session.authVersion ?? 0),
      },
      process.env.JWT_SECRET,
      { expiresIn: ACCESS_TOKEN_EXPIRES_IN_SECONDS }
    );

    return {
      token,
      expiresIn: ACCESS_TOKEN_EXPIRES_IN_SECONDS,
    };
  } catch (error) {
    throw createInternalError("Failed to generate access token.", {
      expose: false,
      cause: error,
    });
  }
};

export const generateRefreshToken = ({
  uid,
  sessionId,
  generation,
  authVersion,
  issuedAt,
  expiresAt,
}) => {
  try {
    return jwt.sign(
      {
        uid: String(uid),
        sid: String(sessionId),
        gen: Number(generation),
        av: Number(authVersion ?? 0),
        iat: Number(issuedAt),
        exp: Math.floor(new Date(expiresAt).getTime() / 1000),
      },
      process.env.JWT_REFRESH
    );
  } catch (error) {
    throw createInternalError("Failed to generate refresh token.", {
      expose: false,
      cause: error,
    });
  }
};
