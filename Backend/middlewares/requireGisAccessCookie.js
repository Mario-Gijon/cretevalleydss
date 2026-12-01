import jwt from "jsonwebtoken";
import { createUnauthorizedError } from "../utils/common/errors.js";
import { GIS_ACCESS_COOKIE_NAME } from "../services/token.service.js";
import { attachActiveSession } from "./attachActiveSession.js";

export const requireGisAccessCookie = async (req, _res, next) => {
  const token = req.cookies?.[GIS_ACCESS_COOKIE_NAME];
  if (!token) {
    return next(createUnauthorizedError("DSS session is required.", { code: "NO_GIS_SESSION" }));
  }
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return next(createUnauthorizedError("DSS session is invalid or expired.", {
      code: error?.name === "TokenExpiredError" ? "GIS_SESSION_EXPIRED" : "GIS_SESSION_INVALID",
      cause: error,
    }));
  }
  try {
    await attachActiveSession(req, decoded);
    return next();
  } catch (error) {
    if (error?.statusCode === 401) return next(error);
    return next(error);
  }
};
