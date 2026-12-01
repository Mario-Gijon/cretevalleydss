import jwt from "jsonwebtoken";
import { createUnauthorizedError } from "../utils/common/errors.js";
import {
  clearGisAccessCookie,
  clearRefreshTokenCookie,
  REFRESH_TOKEN_COOKIE_NAME,
} from "../services/token.service.js";

export const requireRefreshToken = (req, res, next) => {
  const token = req.cookies?.[REFRESH_TOKEN_COOKIE_NAME];
  if (!token) {
    return next(createUnauthorizedError("Token does not exist.", { code: "NO_REFRESH_TOKEN" }));
  }

  try {
    const claims = jwt.verify(token, process.env.JWT_REFRESH);
    if (
      !claims?.uid
      || !claims?.sid
      || !Number.isInteger(claims?.gen)
      || claims.gen < 0
      || !Number.isInteger(claims?.av)
      || claims.av < 0
    ) {
      throw new Error("Refresh session claims are invalid.");
    }
    req.uid = claims.uid;
    req.sid = claims.sid;
    req.refreshClaims = claims;
    req.refreshToken = token;
    return next();
  } catch (error) {
    clearRefreshTokenCookie(res);
    clearGisAccessCookie(res);
    return next(createUnauthorizedError("Invalid refresh token.", {
      code: error?.name === "TokenExpiredError" ? "REFRESH_TOKEN_EXPIRED" : "REFRESH_TOKEN_INVALID",
      cause: error,
    }));
  }
};
