import jwt from "jsonwebtoken";
import { createUnauthorizedError } from "../utils/common/errors.js";
import { GIS_ACCESS_COOKIE_NAME } from "../services/token.service.js";

export const requireGisAccessCookie = (req, _res, next) => {
  try {
    const token = req.cookies?.[GIS_ACCESS_COOKIE_NAME];
    if (!token) {
      return next(createUnauthorizedError("DSS session is required.", { code: "NO_GIS_SESSION" }));
    }
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (!decoded?.uid) throw new Error("Invalid shared session subject.");
    req.uid = decoded.uid;
    req.role = decoded.role ?? "user";
    return next();
  } catch (error) {
    return next(createUnauthorizedError("DSS session is invalid or expired.", {
      code: error?.name === "TokenExpiredError" ? "GIS_SESSION_EXPIRED" : "GIS_SESSION_INVALID",
      cause: error,
    }));
  }
};
