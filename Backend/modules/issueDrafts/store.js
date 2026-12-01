import { IssueDraft } from "../../models/IssueDrafts.js";
import { createConflictError, createNotFoundError } from "../../utils/common/errors.js";
import { DRAFT_ID_PATTERN } from "./input.js";

const draftNotFound = () => createNotFoundError("Issue draft not found.", { code: "DRAFT_NOT_FOUND" });
export const draftConflict = () => createConflictError("This draft changed in another tab. Reload it before continuing.", { code: "DRAFT_CONFLICT" });

export function draftFilter(id, owner) {
  if (typeof id !== "string" || !DRAFT_ID_PATTERN.test(id)) throw draftNotFound();
  return { _id: id.toLowerCase(), owner };
}

export function publicDraft(draft) {
  if (!draft) return null;
  const { _id, state, version, wizard, gis, createdAt, updatedAt } = draft;
  return {
    id: _id, state, version, wizard, gis, createdAt, updatedAt,
    hasGeneratedSelection: Boolean(draft.lastGeneration),
    generatedSelectionCurrent: draft.lastGeneration?.version === version - 1,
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
  const updated = await IssueDraft.findOneAndUpdate(
    { ...key, state: "active", version },
    { $set: fields, $inc: { version: 1 } },
    { new: true, runValidators: true },
  ).lean();
  if (updated) return updated;
  const current = await getDraft(id, owner);
  if (fields.lastOperation && current.state === "active"
    && current.version === version + 1 && current.lastOperation === fields.lastOperation) return current;
  throw draftConflict();
}
