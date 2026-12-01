import { findAuthorizedGisIssues, resolveGisIssueAlternatives, resolveGisReader } from "../modules/gisIntegration/sessionAccess.js";
import { sendSuccess } from "../utils/common/responses.js";

export const verifyGisReader = async (req, res) =>
  sendSuccess(res, "DSS user verified.", await resolveGisReader(String(req.params?.userId || "")));

export const getGisIssueAlternatives = async (req, res) => {
  res.set("Cache-Control", "no-store");
  const data = await resolveGisIssueAlternatives({
    actorId: String(req.get?.("X-GIS-Actor-User") || "").toLowerCase(),
    issueId: String(req.params?.issueId || "").toLowerCase(),
  });
  if (!data) return res.status(404).json({ success: false, message: "Issue not found." });
  return sendSuccess(res, "Issue GIS alternatives loaded.", data);
};

export const listGisIssues = async (req, res) => {
  res.set("Cache-Control", "no-store");
  const data = await findAuthorizedGisIssues(String(req.uid ?? "").toLowerCase(), req.query);
  return sendSuccess(res, "Geographic Issues loaded.", data);
};
