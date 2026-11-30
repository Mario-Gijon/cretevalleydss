import jwt from "jsonwebtoken";
import { createInternalError } from "../utils/common/errors.js";

const ACCESS_TOKEN_EXPIRES_IN_SECONDS = 60 * 15;
const REFRESH_TOKEN_EXPIRES_IN_SECONDS = 60 * 60 * 24 * 30;
const REFRESH_TOKEN_COOKIE_NAME = "refreshToken";
export const GIS_ACCESS_COOKIE_NAME = "dssAccessToken";

const GIS_ACCESS_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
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

export const generateToken = (uid, role = "user") => {
  try {
    const token = jwt.sign({ uid, role }, process.env.JWT_SECRET, {
      expiresIn: ACCESS_TOKEN_EXPIRES_IN_SECONDS,
    });

    return {
      token,
      expiresIn: ACCESS_TOKEN_EXPIRES_IN_SECONDS,
    };
  } catch (error) {
    console.error("Failed to generate access token.", error);

    throw createInternalError("Failed to generate access token.", {
      expose: false,
      cause: error,
    });
  }
};

export const generateRefreshToken = (uid, res) => {
  try {
    const refreshToken = jwt.sign({ uid }, process.env.JWT_REFRESH, {
      expiresIn: REFRESH_TOKEN_EXPIRES_IN_SECONDS,
    });

    res.cookie(REFRESH_TOKEN_COOKIE_NAME, refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      expires: new Date(Date.now() + REFRESH_TOKEN_EXPIRES_IN_SECONDS * 1000),
    });

    return {
      expiresIn: REFRESH_TOKEN_EXPIRES_IN_SECONDS,
    };
  } catch (error) {
    console.error("Failed to generate refresh token.", error);

    throw createInternalError("Failed to generate refresh token.", {
      expose: false,
      cause: error,
    });
  }
};