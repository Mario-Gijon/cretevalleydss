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

const sourceProvider = "cretevalley-gis";

function collectWizardGisSources(wizard = {}) {
  const alternatives = new Set((wizard.alternatives ?? [])
    .filter((item) => item?.gisSource?.provider === sourceProvider
      && item.gisSource.projectId && item.gisSource.geometryId)
    .map((item) => `${item.gisSource.projectId}:${item.gisSource.geometryId}`));
  const criteria = new Set();
  const visit = (nodes) => {
    for (const item of nodes ?? []) {
      if (item?.gisSource?.provider === sourceProvider && item.gisSource.criterionId) {
        criteria.add(String(item.gisSource.criterionId));
      }
      visit(item?.children);
    }
  };
  visit(wizard.criteria);
  return { alternatives, criteria };
}

function sameSet(left, right) {
  return left.size === right.size && [...left].every((value) => right.has(value));
}

function reconcileRemovedWizardSources(previousWizard, nextWizard, gis) {
  const previous = collectWizardGisSources(previousWizard);
  const next = collectWizardGisSources(nextWizard);
  const selectionChanged = !sameSet(previous.alternatives, next.alternatives)
    || !sameSet(previous.criteria, next.criteria);
  let wizardChanged = false;
  const pruneCellSources = (nodes = []) => nodes.map((item) => {
    const children = Array.isArray(item?.children) ? pruneCellSources(item.children) : item?.children;
    const cellSources = item?.gisSource?.cellSources;
    const retainedCellSources = Array.isArray(cellSources)
      ? cellSources.filter((source) => next.alternatives.has(`${source.projectId}:${source.geometryId}`))
      : cellSources;
    const childrenChanged = Array.isArray(item?.children) && children.some((child, index) => child !== item.children[index]);
    const cellSourcesChanged = Array.isArray(cellSources) && retainedCellSources.length !== cellSources.length;
    if (!childrenChanged && !cellSourcesChanged) return item;
    wizardChanged = true;
    return {
      ...item,
      ...(childrenChanged ? { children } : {}),
      ...(cellSourcesChanged ? { gisSource: { ...item.gisSource, cellSources: retainedCellSources } } : {}),
    };
  });
  const criteria = pruneCellSources(nextWizard?.criteria);
  const reconciledWizard = wizardChanged ? { ...nextWizard, criteria } : nextWizard;
  if (!selectionChanged) return { wizard: reconciledWizard, gis };
  return {
    wizard: reconciledWizard,
    gis: {
      ...(gis ?? {}),
      ...(Array.isArray(gis?.alternatives) ? {
        alternatives: gis.alternatives.filter((item) => next.alternatives.has(`${item.projectId}:${item.geometryId}`)),
      } : {}),
      ...(Array.isArray(gis?.criteria) ? {
        criteria: gis.criteria.filter((criterionId) => next.criteria.has(String(criterionId))),
      } : {}),
    },
  };
}

export function createGisSelectionFingerprint(gis = {}) {
  const alternatives = (gis.alternatives ?? []).map((item) => ({
    projectId: String(item.projectId || ""),
    geometryId: String(item.geometryId || ""),
    version: String(item.version || ""),
    publicationId: String(item.publicationId || ""),
  })).sort((left, right) => `${left.projectId}:${left.geometryId}:${left.publicationId}`
    .localeCompare(`${right.projectId}:${right.geometryId}:${right.publicationId}`));
  const criteria = [...new Set((gis.criteria ?? []).map(String))].sort();
  return createHash("sha256").update(JSON.stringify({ alternatives, criteria })).digest("hex");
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
    generatedSelectionCurrent: typeof draft.lastGeneration?.selectionFingerprint === "string"
      ? draft.lastGeneration.selectionFingerprint === createGisSelectionFingerprint(gis)
      : draft.lastGeneration?.version === version - 1,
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
  const previousDraft = Object.hasOwn(nextFields, "wizard")
    ? await getDraft(id, owner)
    : null;
  if (previousDraft && previousDraft.state === "active" && nextFields.state !== "discarded") {
    nextFields.wizard = { ...(previousDraft.wizard ?? {}), ...nextFields.wizard };
    const reconciled = reconcileRemovedWizardSources(previousDraft.wizard, nextFields.wizard, nextFields.gis ?? previousDraft.gis);
    nextFields.wizard = reconciled.wizard;
    if (reconciled.gis !== (nextFields.gis ?? previousDraft.gis)) nextFields.gis = reconciled.gis;
  }
  const update = {
    $set: nextFields,
    $inc: { version: 1 },
    ...(!Object.hasOwn(nextFields, "gis") ? { $unset: { "gis.reviewedPreparation": 1 } } : {}),
  };
  const updated = await IssueDraft.findOneAndUpdate(
    { ...key, state: "active", version },
    update,
    { returnDocument: "after", runValidators: true },
  ).lean();
  if (updated) return updated;
  const current = await getDraft(id, owner);
  if (fields.lastOperation && current.state === "active"
    && current.version === version + 1 && current.lastOperation === fields.lastOperation) return current;
  throw draftConflict();
}
