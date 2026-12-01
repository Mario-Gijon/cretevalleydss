import jwt from "jsonwebtoken";
import { attachActiveSession } from "./attachActiveSession.js";
import { createUnauthorizedError } from "../utils/common/errors.js";

const BEARER_PREFIX = "Bearer ";

const getBearerTokenFromHeader = (authorizationHeader) => {
  if (!authorizationHeader || !authorizationHeader.startsWith(BEARER_PREFIX)) return null;
  return authorizationHeader.slice(BEARER_PREFIX.length).trim() || null;
};

export const requireToken = async (req, _res, next) => {
  const token = getBearerTokenFromHeader(req.headers?.authorization);
  if (!token) {
    return next(createUnauthorizedError("Token does not exist.", { code: "NO_TOKEN" }));
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    await attachActiveSession(req, decoded);
    return next();
  } catch (error) {
    if (error?.name === "TokenExpiredError") {
      return next(createUnauthorizedError("Token expired.", {
        code: "TOKEN_EXPIRED",
        cause: error,
      }));
    }
    if (error?.statusCode === 401) return next(error);
    if (error?.name === "JsonWebTokenError" || error?.name === "NotBeforeError") {
      return next(createUnauthorizedError("Invalid token.", { code: "TOKEN_INVALID", cause: error }));
    }
    return next(error);
  }
};
