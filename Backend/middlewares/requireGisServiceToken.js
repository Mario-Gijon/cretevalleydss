import { timingSafeEqual } from "node:crypto";
import { createUnauthorizedError } from "../utils/common/errors.js";

export const requireGisServiceToken = (req, _res, next) => {
  const expected = process.env.GIS_SERVICE_TOKEN || "";
  const supplied = req.get("X-GIS-Service-Token") || "";
  const valid = expected.length >= 24 && supplied.length === expected.length
    && timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
  if (!valid) {
    return next(createUnauthorizedError("GIS service authentication is required.", {
      code: "GIS_SERVICE_UNAUTHORIZED",
    }));
  }
  return next();
};
