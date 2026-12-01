import { Alternative } from "../models/Alternatives.js";
import { Issue } from "../models/Issues.js";
import { User } from "../models/Users.js";
import { assertUserCanAccessIssue } from "../modules/issues/shared/queries.js";
import { toIdString } from "../utils/common/ids.js";
import { sendSuccess } from "../utils/common/responses.js";

const USER_ID_PATTERN = /^[a-f0-9]{24}$/i;

export const verifyGisReader = async (req, res) => {
  const userId = String(req.params?.userId || "");
  if (!USER_ID_PATTERN.test(userId)) {
    return res.status(404).json({ success: false, message: "DSS user not found." });
  }
  const user = await User.findOne({ _id: userId, isDeleted: { $ne: true } })
    .select("role")
    .lean();
  if (!user) {
    return res.status(404).json({ success: false, message: "DSS user not found." });
  }
  return sendSuccess(res, "DSS user verified.", {
    userId: String(user._id),
    role: user.role ?? "user",
  });
};


const ISSUE_ID_PATTERN = /^[a-f0-9]{24}$/i;

/** Return only the GIS sources frozen into an Issue the actor may access. */
export const getGisIssueAlternatives = async (req, res) => {
  res.set("Cache-Control", "no-store");
  const actorId = String(req.get?.("X-GIS-Actor-User") || "").toLowerCase();
  const issueId = String(req.params?.issueId || "").toLowerCase();
  if (!USER_ID_PATTERN.test(actorId) || !ISSUE_ID_PATTERN.test(issueId)) {
    return res.status(404).json({ success: false, message: "Issue not found." });
  }

  const actorExists = await User.exists({ _id: actorId, accountConfirm: true, isDeleted: { $ne: true } });
  if (!actorExists) {
    return res.status(404).json({ success: false, message: "Issue not found." });
  }

  const issue = await Issue.findById(issueId)
    .select("_id name active ownerId gisIntegration")
    .lean();
  if (!issue) {
    return res.status(404).json({ success: false, message: "Issue not found." });
  }

  await assertUserCanAccessIssue({
    issue,
    userId: actorId,
    message: "You are not allowed to view GIS alternatives for this issue.",
  });

  const sourceByAlternative = new Map(
    (issue.gisIntegration?.alternatives || []).map((source) => [
      toIdString(source.alternative),
      source,
    ])
  );
  const alternativeDocs = await Alternative.find({ issue: issue._id })
    .select("_id name description position")
    .sort({ position: 1, _id: 1 })
    .lean();
  const alternatives = alternativeDocs.flatMap((alternative) => {
    const id = toIdString(alternative._id);
    const source = sourceByAlternative.get(id);
    if (!source) return [];
    return [{
      id,
      name: alternative.name,
      description: alternative.description || null,
      position: alternative.position,
      source: {
        publicationId: source.publicationId,
        geometryId: source.geometryId,
        ...(source.projectId && { projectId: source.projectId }),
        ...(source.geometryType && { geometryType: source.geometryType }),
        ...(source.geometryRevision && { geometryRevision: source.geometryRevision }),
        ...(source.geometryFingerprint && { geometryFingerprint: source.geometryFingerprint }),
      },
    }];
  });

  const criteria = (issue.gisIntegration?.criteria || []).map((criterion) => {
    const valueByAlternative = new Map(
      (criterion.values || []).map((entry) => [toIdString(entry.alternative), entry])
    );
    return {
      id: toIdString(criterion.criterion),
      publicationId: criterion.publicationId,
      criterionId: criterion.gisCriterionId,
      name: criterion.sourceName,
      description: criterion.sourceDescription,
      unit: criterion.unit,
      autoEvaluation: criterion.autoEvaluation === true,
      values: alternatives.map((alternative) => {
        const value = valueByAlternative.get(alternative.id);
        return {
          alternativeId: alternative.id,
          value: typeof value?.value === "number" && Number.isFinite(value.value) ? value.value : null,
          status: value?.status || "missing_source",
          unit: value?.unit || criterion.unit || "",
          geometryId: value?.geometryId || null,
          ...(value?.publicationId && { publicationId: value.publicationId }),
          ...(value?.provenance && { provenance: value.provenance }),
        };
      }),
    };
  });

  return sendSuccess(res, "Issue GIS alternatives loaded.", {
    issue: {
      id: toIdString(issue._id),
      name: issue.name,
      status: issue.active === false ? "finished" : "active",
    },
    alternatives,
    criteria,
  });
};
