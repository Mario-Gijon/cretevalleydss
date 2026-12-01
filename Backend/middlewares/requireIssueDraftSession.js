import { requireGisAccessCookie } from "./requireGisAccessCookie.js";
import { requireToken } from "./requireToken.js";
import { createForbiddenError } from "../utils/common/errors.js";

export const requireIssueDraftSession = (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (req.get("authorization")) return requireToken(req, res, next);
  req.gisDraftSession = true;
  if (req.method !== "GET") {
    const origin = req.get("origin");
    const allowed = [process.env.ORIGIN_FRONT, process.env.GIS_FRONTEND_URL].filter(Boolean)
      .map((value) => { try { return new URL(value).origin; } catch { return null; } });
    if (!origin || !allowed.includes(origin)) return next(createForbiddenError("Draft request origin is not allowed."));
  }
  return requireGisAccessCookie(req, res, next);
};
