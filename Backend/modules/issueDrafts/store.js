import { createHash } from "node:crypto";
import { IssueDraft } from "../../models/IssueDrafts.js";
import { createConflictError, createNotFoundError } from "../../utils/common/errors.js";
import { DRAFT_ID_PATTERN } from "./input.js";

const draftNotFound = () => createNotFoundError("Issue draft not found.", { code: "DRAFT_NOT_FOUND" });
export const draftConflict = () => createConflictError("This draft changed in another tab. Reload it before continuing.", { code: "DRAFT_CONFLICT" });

export function draftFilter(id, owner) {
  if (typeof id !== "string" || !DRAFT_ID_PATTERN.test(id)) throw draftNotFound();
  return { _id: id.toLowerCase(), owner };
}

export function publicDraft(draft, sessionId) {
  if (!draft) return null;
  const { _id, state, version, wizard, gis, createdAt, updatedAt } = draft;
  const safeGis = { ...(gis ?? {}) };
  const review = safeGis.reviewedPreparation;
  delete safeGis.reviewedPreparation;
  const preparationReviewed = state === "active" && review?.state === "reviewed" && review?.draftVersion === version
    && review?.formatVersion === "issue-preparation-sha256-v2"
    && /^[a-f0-9]{64}$/.test(String(review?.fingerprint || ""))
    && review?.sessionBindingHash === createHash("sha256").update(String(sessionId || "")).digest("hex")
    && JSON.stringify(review?.alternatives) === JSON.stringify((gis?.alternatives ?? []).map(({ projectId, geometryId, version: geometryVersion }) => ({ projectId, geometryId, version: geometryVersion })))
    && JSON.stringify(review?.criteria) === JSON.stringify(gis?.criteria ?? []);
  return {
    id: _id, state, version, wizard, gis: safeGis, createdAt, updatedAt,
    hasGeneratedSelection: Boolean(draft.lastGeneration),
    generatedSelectionCurrent: draft.lastGeneration?.version === version - 1,
    preparationReviewed: Boolean(preparationReviewed),
  };
}

export async function activeDraft(owner) {
  return IssueDraft.findOne({ owner, state: "active" }).lean();
}

export async function startDraft(owner, makeWizard = async () => ({})) {
  await IssueDraft.init();
  const existing = await activeDraft(owner);
  if (existing) return existing;
  try {
    return await IssueDraft.create({ owner, wizard: await makeWizard() });
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const concurrent = await activeDraft(owner);
    if (!concurrent) throw draftConflict();
    return concurrent;
  }
}

export async function getDraft(id, owner) {
  const draft = await IssueDraft.findOne(draftFilter(id, owner)).lean();
  if (!draft) throw draftNotFound();
  return draft;
}

export async function changeDraft(id, owner, version, fields) {
  const key = draftFilter(id, owner);
  const nextFields = { ...fields };
  if (Object.hasOwn(nextFields, "gis")) {
    nextFields.gis = { ...(nextFields.gis ?? {}) };
    delete nextFields.gis.reviewedPreparation;
  }
  const update = {
    $set: nextFields,
    $inc: { version: 1 },
    ...(!Object.hasOwn(nextFields, "gis") ? { $unset: { "gis.reviewedPreparation": 1 } } : {}),
  };
  const updated = await IssueDraft.findOneAndUpdate(
    { ...key, state: "active", version },
    update,
    { new: true, runValidators: true },
  ).lean();
  if (updated) return updated;
  const current = await getDraft(id, owner);
  if (fields.lastOperation && current.state === "active"
    && current.version === version + 1 && current.lastOperation === fields.lastOperation) return current;
  throw draftConflict();
}
