import { IssueDraft } from "../../models/IssueDrafts.js";
import {
  ALTERNATIVE_NAME_MAX_LENGTH, CRITERION_DESCRIPTION_MAX_LENGTH, CRITERION_NAME_MAX_LENGTH,
} from "../issues/shared/entityLimits.js";
import { getAvailableIssueModelsPayload } from "../issues/catalog/index.js";
import {
  fetchGisPublication, GIS_PUBLICATION_UUID_RE, publishPreparedGisSelection,
} from "../gisIntegration/gisPublicationClient.js";
import { AppError, createBadRequestError } from "../../utils/common/errors.js";
import { draftConflict, draftFilter, getDraft } from "./store.js";

const provider = "cretevalley-gis";
const managed = (item) => item?.gisSource?.provider === provider && item.gisSource.draftManaged === true;
const GEOMETRY_FINGERPRINT_RE = /^[a-f0-9]{64}$/;

function verifiedGeometrySnapshot(alternative) {
  return Number.isInteger(alternative?.geometry_revision) && alternative.geometry_revision > 0
    && GEOMETRY_FINGERPRINT_RE.test(alternative?.geometry_fingerprint || "")
    ? { geometryRevision: alternative.geometry_revision, geometryFingerprint: alternative.geometry_fingerprint }
    : null;
}

async function hydratePreviousGeometrySnapshots(wizard, selection, ownerUserId) {
  const selectedIds = new Set((selection.alternatives ?? []).map((item) => item.geometryId));
  const publications = new Map();
  let changed = false;
  const alternatives = await Promise.all((wizard.alternatives ?? []).map(async (alternative) => {
    const source = alternative.gisSource;
    if (source?.provider !== provider || !selectedIds.has(source.geometryId)) return alternative;
    const publicationId = source.publicationId;
    if (!GIS_PUBLICATION_UUID_RE.test(String(publicationId || ""))) {
      throw new AppError("The existing GIS geometry snapshot cannot be verified. Replace the GIS selection before continuing.", {
        statusCode: 412, code: "GIS_GEOMETRY_SNAPSHOT_UNVERIFIED",
      });
    }
    let publication = publications.get(publicationId);
    if (!publication) {
      publication = await fetchGisPublication(publicationId, ownerUserId);
      publications.set(publicationId, publication);
    }
    const geometry = publication.comparison.alternatives.find((item) => item?.geometry_id === source.geometryId);
    const snapshot = verifiedGeometrySnapshot(geometry);
    if (!snapshot) {
      throw new AppError("The existing GIS publication has no verifiable geometry fingerprint. Replace the GIS selection before continuing.", {
        statusCode: 412, code: "GIS_GEOMETRY_SNAPSHOT_UNVERIFIED",
      });
    }
    changed = true;
    return { ...alternative, gisSource: { ...source, ...snapshot } };
  }));
  return changed ? { ...wizard, alternatives } : wizard;
}

export async function findDefaultGisModel() {
  const { models } = await getAvailableIssueModelsPayload();
  return models.find((model) => model.apiModelKey === "topsis" && model.implementationStatus === "ready" && model.publicUsable === true) ?? null;
}

function uniqueName(raw, hint, used, limit) {
  const base = (String(raw).trim().replace(/\s+/g, " ") || hint).slice(0, limit);
  let name = base;
  let index = 0;
  while (used.has(name.toLocaleLowerCase())) {
    index += 1;
    const suffix = index === 1 && hint ? ` (${hint.slice(0, 25)})` : ` (${index})`;
    name = base.slice(0, limit - suffix.length).trimEnd() + suffix;
  }
  used.add(name.toLocaleLowerCase());
  return name;
}

function appendPublicationIds(existing, additions) {
  const publicationIds = [...new Set([...existing, ...additions])];
  if (publicationIds.length > 200) {
    throw createBadRequestError("GIS source history exceeds 200 publications. Replace the GIS selection before continuing.");
  }
  return publicationIds;
}

function criterionLeaves(criteria) {
  return criteria.flatMap((item) => item.children?.length ? criterionLeaves(item.children) : [item]);
}

const GIS_CATEGORY_NAMES = {
  geometry: "Geometría",
  elevation: "Elevación",
  slope: "Pendientes",
  aspect: "Orientación de laderas",
};

function parentWeightingAvailable(criteria) {
  const leaves = [];
  const visit = (nodes, parent = null, grandparent = null) => {
    for (const item of nodes) {
      if (!item.children?.length) leaves.push({ parent, grandparent });
      else visit(item.children, item, parent);
    }
  };
  visit(criteria);
  if (leaves.length < 2 || leaves.some(({ parent }) => !parent || !parent.children?.length)) return false;
  const parents = new Map();
  for (const { parent, grandparent } of leaves) {
    if (parent.children.some((item) => item.children?.length)) return false;
    const parentKey = String(parent.id);
    parents.set(parentKey, { parent, grandparent });
  }
  const groups = [...parents.values()];
  const sharedLayer = groups[0]?.grandparent?.id ?? null;
  return groups.every(({ grandparent }) => (grandparent?.id ?? null) === sharedLayer);
}

function supportsHierarchicalCriteria(wizard) {
  const model = wizard.selectedModel;
  return model?.isMultiCriteria === true
    && model?.usesCriteriaWeights === true
    && String(model?.apiModelKey || "").toLowerCase() !== "topsis";
}

function createCategoryHierarchy(criteria, definitions) {
  const copyTree = (nodes) => nodes.map((item) => ({
    ...item,
    ...(item.children ? { children: copyTree(item.children) } : {}),
  }));
  const copiedCriteria = copyTree(criteria);
  const flatLeaves = [];
  const usedNames = new Set();
  const usedIds = new Set();
  const collect = (nodes) => nodes.forEach((item) => {
    usedNames.add(String(item.name || "").toLocaleLowerCase());
    usedIds.add(item.id);
    collect(item.children ?? []);
  });
  collect(copiedCriteria);
  const remaining = copiedCriteria.filter((item) => {
    if (!managed(item) || item.children?.length) return true;
    const categoryId = item.gisSource.categoryId ?? definitions.get(item.gisSource.criterionId)?.definition.category;
    if (!categoryId) return true;
    flatLeaves.push(item);
    return false;
  });
  const groups = new Map();
  const take = (leaf) => {
    const categoryId = leaf.gisSource.categoryId ?? definitions.get(leaf.gisSource.criterionId).definition.category;
    if (!groups.has(categoryId)) groups.set(categoryId, []);
    groups.get(categoryId).push(leaf);
  };
  flatLeaves.forEach(take);

  for (const [categoryId, children] of groups) {
    const categoryNode = remaining.find((item) => item.id === `gis-category:${categoryId}`
      || (managed(item) && item.gisSource.categoryId === categoryId));
    if (categoryNode) {
      categoryNode.children = [...(categoryNode.children ?? []), ...children];
      continue;
    }
    let id = `gis-category:${categoryId}`;
    while (usedIds.has(id)) id += ":gis";
    usedIds.add(id);
    const label = uniqueName(GIS_CATEGORY_NAMES[categoryId] ?? String(categoryId), "GIS", usedNames, CRITERION_NAME_MAX_LENGTH);
    remaining.push({
      id,
      name: label,
      description: "",
      type: "group",
      children,
      gisSource: { provider, draftManaged: true, categoryId },
    });
  }
  return remaining;
}

function prunePriorGenerated(nodes) {
  return nodes.flatMap((item) => {
    const children = prunePriorGenerated(item.children ?? []);
    if (!managed(item)) return [{ ...item, children }];
    if (!children.length) return [];
    const { gisSource: _removed, ...manualParent } = item;
    return [{ ...manualParent, children }];
  });
}

function publicationMap(publications, selection) {
  const items = new Map();
  const definitions = new Map();
  const projects = new Set();
  for (const publication of publications) {
    if (!GIS_PUBLICATION_UUID_RE.test(publication.id) || !GIS_PUBLICATION_UUID_RE.test(publication.projectId)
      || projects.has(publication.projectId) || !Array.isArray(publication.alternatives)
      || !Array.isArray(publication.criteria)) throw new Error("GIS returned an invalid publication.");
    projects.add(publication.projectId);
    for (const geometry of publication.alternatives) {
      const key = `${publication.projectId}:${geometry.geometryId}`;
      if (items.has(key) || !GIS_PUBLICATION_UUID_RE.test(geometry.geometryId)) throw new Error("GIS returned duplicate geometry references.");
      if (!Number.isInteger(geometry.geometryRevision) || geometry.geometryRevision < 1
        || !GEOMETRY_FINGERPRINT_RE.test(geometry.geometryFingerprint || "")) {
        throw new AppError("GIS returned a geometry without a verifiable revision and fingerprint.", {
          statusCode: 422, code: "GIS_SNAPSHOT_INVALID",
        });
      }
      items.set(key, { publication, geometry });
    }
    const ids = new Set(publication.criteria.map(({ id }) => id));
    if (ids.size !== selection.criteria.length || selection.criteria.some((id) => !ids.has(id))) {
      throw new Error("GIS returned a different criterion selection.");
    }
    for (const criterion of publication.criteria) {
      const previous = definitions.get(criterion.id);
      if (previous && (previous.definition.unit !== criterion.unit || previous.definition.definition_version !== criterion.definition_version
        || previous.definition.method !== criterion.method || previous.definition.category !== criterion.category)) throw new Error("The published criterion definitions disagree across projects.");
      if (previous) previous.publicationIds.push(publication.id);
      else definitions.set(criterion.id, { definition: criterion, publicationIds: [publication.id] });
    }
  }
  if (items.size !== selection.alternatives.length) throw new Error("GIS returned a different alternative selection.");
  return { items, definitions };
}

export function mergePreparedGisSelection(wizard, selection, publications, mode) {
  const { items, definitions } = publicationMap(publications, selection);
  const oldAlternatives = wizard.alternatives ?? [];
  const oldCriteria = wizard.criteria ?? [];
  const oldGeneratedAlternatives = new Map(oldAlternatives.filter(managed).map((item) => [item.gisSource.geometryId, item]));
  const oldGeneratedCriteria = new Map(criterionLeaves(oldCriteria).filter(managed).map((item) => [item.gisSource.criterionId, item]));
  const oldSourceCriteria = new Map(criterionLeaves(oldCriteria)
    .filter((item) => item.gisSource?.provider === provider)
    .map((item) => [item.gisSource.criterionId, item]));
  const keptAlternatives = mode === "replace" ? oldAlternatives.filter((item) => !managed(item)) : [...oldAlternatives];
  const retainedGisAlternatives = new Map(keptAlternatives
    .filter((item) => item.gisSource?.provider === provider)
    .map((item) => [item.gisSource.geometryId, item]));
  const currentPublicationByGeometry = new Map(selection.alternatives.map((reference) => [
    reference.geometryId,
    items.get(`${reference.projectId}:${reference.geometryId}`).publication.id,
  ]));
  const hasNewCriteria = mode === "replace" || selection.criteria.some((id) => !oldSourceCriteria.has(id));
  const alternativeNames = new Set(keptAlternatives.map((item) => String(item.name || "").toLocaleLowerCase()));
  const alternatives = [...keptAlternatives];
  const assignedAlternatives = selection.alternatives.map((reference) => {
    const matched = items.get(`${reference.projectId}:${reference.geometryId}`);
    if (!matched) throw new Error("A selected geometry is missing from the GIS publications.");
    const { publication, geometry } = matched;
    const retainedIndex = alternatives.findIndex((item) => item.gisSource?.provider === provider
      && item.gisSource.geometryId === reference.geometryId);
    if (retainedIndex >= 0) {
      const previous = alternatives[retainedIndex];
      const previousRevision = previous.gisSource.geometryRevision;
      const previousFingerprint = previous.gisSource.geometryFingerprint;
      if (mode === "append" && (!Number.isInteger(previousRevision) || previousRevision < 1
        || !GEOMETRY_FINGERPRINT_RE.test(previousFingerprint || ""))) {
        throw new AppError("The existing GIS geometry snapshot cannot be verified. Replace the GIS selection before continuing.", {
          statusCode: 412, code: "GIS_GEOMETRY_SNAPSHOT_UNVERIFIED",
        });
      }
      if (mode === "append" && (previousRevision !== geometry.geometryRevision
        || previousFingerprint !== geometry.geometryFingerprint)) {
        throw new AppError("A selected GIS geometry changed since it was imported. Replace the GIS selection explicitly before adding criteria.", {
          statusCode: 412, code: "GIS_GEOMETRY_CHANGED",
        });
      }
      const publicationIds = previous.gisSource.publicationIds ?? [previous.gisSource.publicationId];
      alternatives[retainedIndex] = hasNewCriteria ? {
        ...previous,
        gisSource: {
          ...previous.gisSource,
          publicationIds: appendPublicationIds([previous.gisSource.publicationId, ...publicationIds], [publication.id]),
        },
      } : previous;
    } else {
      const previous = oldGeneratedAlternatives.get(reference.geometryId);
      alternatives.push({
        ...previous,
        id: previous?.id ?? `gis-alt:${geometry.geometryId}`,
        name: uniqueName(previous?.name ?? geometry.name, publication.projectName ?? "GIS", alternativeNames, ALTERNATIVE_NAME_MAX_LENGTH),
        description: previous?.description ?? "",
        gisSource: {
          provider, draftManaged: true, publicationId: publication.id,
          publicationIds: [publication.id],
          geometryId: geometry.geometryId, projectId: publication.projectId, originalName: geometry.name,
          geometryRevision: geometry.geometryRevision, geometryFingerprint: geometry.geometryFingerprint,
        },
      });
    }
    return { ...reference, publicationId: publication.id };
  });

  const baseCriteria = mode === "replace" ? prunePriorGenerated(oldCriteria) : [...oldCriteria];
  const criterionNames = new Set();
  const criterionIds = new Set();
  const collect = (nodes) => nodes.forEach((node) => {
    criterionNames.add(String(node.name || "").toLocaleLowerCase());
    criterionIds.add(node.id);
    collect(node.children ?? []);
  });
  collect(baseCriteria);
  const pending = new Set(selection.criteria);
  const missingCriterionPublicationIds = (criterion) => {
    const retainedPublications = criterion.gisSource.publicationIds ?? [criterion.gisSource.publicationId];
    return [...new Set(selection.alternatives.flatMap((reference) => {
      const alternative = retainedGisAlternatives.get(reference.geometryId);
      if (!alternative) return [currentPublicationByGeometry.get(reference.geometryId)];
      const sourcePublications = alternative.gisSource.publicationIds ?? [alternative.gisSource.publicationId];
      return sourcePublications.some((id) => retainedPublications.includes(id))
        ? [] : [currentPublicationByGeometry.get(reference.geometryId)];
    }))];
  };
  const updateCriteria = (nodes) => nodes.map((item) => {
    if (item.gisSource?.provider !== provider || !pending.has(item.gisSource.criterionId) || item.children?.length) {
      return Array.isArray(item.children) && item.children.length ? { ...item, children: updateCriteria(item.children) } : item;
    }
    const id = item.gisSource.criterionId;
    pending.delete(id);
    const retainedPublications = item.gisSource.publicationIds ?? [item.gisSource.publicationId];
    const additions = missingCriterionPublicationIds(item);
    return {
      ...item,
      gisSource: {
        ...item.gisSource,
        publicationIds: appendPublicationIds(
          [item.gisSource.publicationId, ...retainedPublications],
          additions,
        ),
      },
    };
  });
  let criteria = updateCriteria(baseCriteria);
  for (const id of pending) {
    const { definition, publicationIds } = definitions.get(id);
    const previous = oldGeneratedCriteria.get(id);
    let nextId = previous?.id ?? `gis-criterion:${id}`;
    while (criterionIds.has(nextId)) nextId += ":gis";
    criterionIds.add(nextId);
    criteria.push({
      ...previous,
      id: nextId,
      name: uniqueName(previous?.name ?? definition.name, "GIS", criterionNames, CRITERION_NAME_MAX_LENGTH),
      description: previous?.description ?? String(definition.description || "").slice(0, CRITERION_DESCRIPTION_MAX_LENGTH),
      type: previous?.type ?? "benefit",
      children: [],
      gisSource: {
        provider, draftManaged: true, publicationId: publicationIds[0], publicationIds, criterionId: id,
        categoryId: definition.category,
      },
    });
  }
  if (supportsHierarchicalCriteria(wizard)) {
    const hierarchicalCriteria = createCategoryHierarchy(criteria, definitions);
    if (parentWeightingAvailable(hierarchicalCriteria)) criteria = hierarchicalCriteria;
  }
  if (wizard.selectedModel?.isMultiCriteria === false && criterionLeaves(criteria).length > 1) {
    throw createBadRequestError("The selected model supports one criterion. Reduce the criteria or change the model in DSS.");
  }
  const activeStep = wizard.selectedModel && (!wizard.activeStep || wizard.activeStep <= 1) ? 1 : (wizard.activeStep ?? 0);
  return {
    wizard: { draftVersion: 1, ...wizard, activeStep, alternatives, criteria },
    gis: { ...selection, alternatives: assignedAlternatives },
  };
}

export async function generateIssueDraft({ id, owner, version, mode, publish = publishPreparedGisSelection }) {
  const draft = await getDraft(id, owner);
  if (draft.state !== "active") throw draftConflict();
  if (draft.version === version + 1 && draft.lastGeneration?.version === version && draft.lastGeneration?.mode === mode) return draft;
  if (draft.version !== version) throw draftConflict();
  const selection = { ...draft.gis, criteria: draft.gis?.criteria ?? [] };
  if (selection.step !== 2 || !selection.alternatives?.length) throw createBadRequestError("Review at least one GIS alternative before generating.");
  if (!["append", "replace"].includes(mode)) throw createBadRequestError("Choose how to apply the GIS selection.");
  let published;
  try {
    published = await publish(draft, owner);
  } catch (error) {
    const statusCode = [404, 409, 412, 413, 422].includes(error.status) ? error.status : 502;
    throw new AppError(statusCode === 502 ? "The GIS service could not publish the selection. Retry the same draft." : error.message,
      { statusCode, code: error.code || "GIS_UNAVAILABLE" });
  }
  let preparedWizard;
  try {
    preparedWizard = mode === "append"
      ? await hydratePreviousGeometrySnapshots(draft.wizard, selection, owner)
      : draft.wizard;
  } catch (error) {
    if (error instanceof AppError) throw error;
    const code = error?.code || "GIS_UNAVAILABLE";
    const statusCode = code === "PUBLICATION_NOT_FOUND" ? 412 : 502;
    throw new AppError(statusCode === 412
      ? "The existing GIS publication could not be verified. Replace the GIS selection before continuing."
      : "The GIS service could not verify the existing geometry snapshot. Retry the same draft.",
    { statusCode, code: statusCode === 412 ? "GIS_GEOMETRY_SNAPSHOT_UNVERIFIED" : code });
  }
  const { wizard, gis } = mergePreparedGisSelection(preparedWizard, selection, published, mode);
  if (Buffer.byteLength(JSON.stringify(wizard), "utf8") > 70_000) {
    throw new AppError("The resulting wizard exceeds its supported size.", { statusCode: 413, code: "DRAFT_RESULT_TOO_LARGE" });
  }
  const updated = await IssueDraft.findOneAndUpdate(
    { ...draftFilter(id, owner), state: "active", version },
    { $set: { wizard, gis, submission: null, lastGeneration: { version, mode } }, $inc: { version: 1 } },
    { new: true },
  ).lean();
  if (updated) return updated;
  const latest = await getDraft(id, owner);
  if (latest.state === "active" && latest.version === version + 1
    && latest.lastGeneration?.version === version && latest.lastGeneration?.mode === mode) return latest;
  throw draftConflict();
}
