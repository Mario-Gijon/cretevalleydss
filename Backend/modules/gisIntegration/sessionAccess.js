import { Alternative } from "../../models/Alternatives.js";
import { Issue } from "../../models/Issues.js";
import { Participation } from "../../models/Participations.js";
import { ExitUserIssue } from "../../models/ExitUserIssue.js";
import { User } from "../../models/Users.js";
import { assertUserCanAccessIssue } from "../issues/shared/queries.js";
import { toIdString } from "../../utils/common/ids.js";
import { createBadRequestError, createNotFoundError, createUnauthorizedError } from "../../utils/common/errors.js";
import { serializeGisDecisionResult } from "./serializeGisDecisionResult.js";

const USER_ID_PATTERN = /^[a-f0-9]{24}$/i;

export function isConfirmedGisUser(userId) {
  return USER_ID_PATTERN.test(String(userId || "")) && User.exists({ _id: userId, accountConfirm: true, isDeleted: { $ne: true } });
}

export async function resolveGisReader(userId) {
  if (!USER_ID_PATTERN.test(userId)) throw createNotFoundError("DSS user not found.");
  const user = await User.findOne({ _id: userId, accountConfirm: true, isDeleted: { $ne: true } })
    .select("role")
    .lean();
  if (!user) throw createNotFoundError("DSS user not found.");
  return { userId: String(user._id), role: user.role ?? "user" };
}

const ISSUE_ID_PATTERN = /^[a-f0-9]{24}$/i;

/** Return only the GIS sources frozen into an Issue the actor may access. */
export const resolveGisIssueAlternatives = async ({ actorId, issueId }) => {
  if (!ISSUE_ID_PATTERN.test(issueId) || !await isConfirmedGisUser(actorId)) return null;

  const issue = await Issue.findById(issueId)
    .select("_id name active ownerId gisIntegration inputContractVersion currentStage consensusPhase modelParameters")
    .lean();
  if (!issue) return null;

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

  const decisionResult = await serializeGisDecisionResult({
    issue, alternatives: alternativeDocs.map((item) => ({ id: toIdString(item._id) })),
  });
  return {
    issue: {
      id: toIdString(issue._id),
      name: issue.name,
      status: issue.active === false ? "finished" : "active",
    },
    alternatives,
    criteria,
    ...(decisionResult ? { decisionResult } : {}),
  };
};

export const findAuthorizedGisIssues = async (actorId, filters) => {
  if (!await isConfirmedGisUser(actorId)) throw createUnauthorizedError("A current DSS account is required.");
  const query = typeof filters.q === "string" ? filters.q.trim() : "";
  const limit = Number(filters.limit ?? 50);
  const offset = Number(filters.offset ?? 0);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0
    || offset > 50_000 || query.length > 120 || Array.isArray(filters.q)) {
    throw createBadRequestError("Invalid Issue list filters.");
  }

  const [accepted, hidden] = await Promise.all([
    Participation.distinct("issue", { expert: actorId, invitationStatus: "accepted" }),
    ExitUserIssue.distinct("issue", { user: actorId, hidden: true }),
  ]);
  const match = {
    "gisIntegration.alternatives.0": { $exists: true },
    $and: [
      { $or: [{ ownerId: actorId }, { _id: { $in: accepted } }] },
      { $or: [{ active: { $ne: false } }, { _id: { $nin: hidden } }] },
    ],
    ...(query && { name: { $regex: query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } }),
  };
  const rows = await Issue.find(match)
    .select("_id ownerId active name gisIntegration.alternatives")
    .sort({ updatedAt: -1, _id: -1 })
    .skip(offset)
    .limit(limit + 1)
    .lean();
  const items = rows.slice(0, limit).map((issue) => ({
    id: toIdString(issue._id),
    name: issue.name,
    role: toIdString(issue.ownerId) === actorId ? "creator" : "expert",
    status: issue.active === false ? "finished" : "active",
    geometryCount: issue.gisIntegration.alternatives.length,
  }));
  return { items, nextOffset: rows.length > limit ? offset + limit : null };
};
