import { IssueDraft } from "../../models/IssueDrafts.js";
import {
  ALTERNATIVE_NAME_MAX_LENGTH, CRITERION_DESCRIPTION_MAX_LENGTH, CRITERION_NAME_MAX_LENGTH,
} from "../issues/shared/entityLimits.js";
import { getAvailableIssueModelsPayload } from "../issues/catalog/index.js";
import {
  fetchGisPublication, GIS_PUBLICATION_UUID_RE, publishPreparedGisSelection,
} from "../gisIntegration/gisPublicationClient.js";
import { createHash } from "node:crypto";
import { AppError, createBadRequestError } from "../../utils/common/errors.js";
import { createGisSelectionFingerprint, draftConflict, draftFilter, getDraft } from "./store.js";
import { isCurrentPreparationReview } from "./reviewPreparation.js";
import { SOLAR_CRITERIA, validateSolarPublicationDocument } from "../gisIntegration/solarPublicationContract.js";

const provider = "cretevalley-gis";
const managed = (item) => item?.gisSource?.provider === provider && item.gisSource.draftManaged === true;
const GEOMETRY_FINGERPRINT_RE = /^[a-f0-9]{64}$/;
const PREPARATION_FINGERPRINT_RE = /^[a-f0-9]{64}$/;
const MAX_RETAINED_PUBLICATION_BYTES = 8 * 1024 * 1024;
const SOLAR_CRITERION_IDS = new Set([
  "solar-irradiation-mean-pvgis6-era5-horizontal-2014-2024",
  "solar-irradiation-mean-pvgis6-era5-optimal-2014-2024",
  "solar-irradiation-mean-pvgis6-sarah3-horizontal-2014-2024",
  "solar-irradiation-mean-pvgis6-sarah3-optimal-2014-2024",
]);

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
  return { wizard: changed ? { ...wizard, alternatives } : wizard, publications };
}

const SOLAR_REFERENCE_FIELDS = [
  "criterionId", "geometryId", "publicationId", "preparationFingerprint", "snapshotId", "projectId",
  "geometryRevision", "geometryFingerprintFormat", "geometryFingerprint", "solarGeometryFingerprintFormat",
  "solarGeometryFingerprint", "executionFingerprint", "contentFingerprint", "compatibilitySha256", "productId",
];

function exactSolarReference(supplied, archived) {
  return SOLAR_REFERENCE_FIELDS.every((field) => supplied?.[field] === archived?.[field]);
}

async function validateRetainedSolarSources(wizard, ownerUserId, publicationCache = new Map()) {
  const solarCriteria = criterionLeaves(wizard.criteria ?? [])
    .filter((criterion) => SOLAR_CRITERIA[criterion.gisSource?.criterionId]);
  const gisAlternatives = (wizard.alternatives ?? []).filter((alternative) => alternative.gisSource?.provider === provider);
  if (!solarCriteria.length || !gisAlternatives.length) return;
  const validatedByPublication = new Map();
  let totalBytes = 0;
  for (const criterion of solarCriteria) {
    const criterionId = criterion.gisSource.criterionId;
    const sources = criterion.gisSource.cellSources;
    const sourceByGeometry = new Map();
    if (!Array.isArray(sources)) {
      throw new AppError("A retained solar criterion has no exact frozen source references.", {
        statusCode: 409, code: "GIS_SOLAR_CELL_SOURCE_MISSING",
      });
    }
    for (const source of sources) {
      if (source?.criterionId !== criterionId || sourceByGeometry.has(source.geometryId)) {
        throw new AppError("A retained solar criterion has ambiguous frozen source references.", {
          statusCode: 409, code: "GIS_SOLAR_SOURCE_AMBIGUOUS",
        });
      }
      sourceByGeometry.set(source.geometryId, source);
    }
    if (sourceByGeometry.size !== gisAlternatives.length) {
      throw new AppError("A retained solar criterion has sources outside the exact GIS alternative set.", {
        statusCode: 409, code: "GIS_SOLAR_SOURCE_AMBIGUOUS",
      });
    }
    const criterionScope = criterion.gisSource.publicationIds ?? [criterion.gisSource.publicationId];
    for (const alternative of gisAlternatives) {
      const source = sourceByGeometry.get(alternative.gisSource.geometryId);
      const alternativeScope = alternative.gisSource.publicationIds ?? [alternative.gisSource.publicationId];
      if (!source || !criterionScope.includes(source.publicationId) || !alternativeScope.includes(source.publicationId)) {
        throw new AppError("A retained solar value is not linked to its selected alternative and criterion.", {
          statusCode: 409, code: "GIS_SOLAR_CELL_SOURCE_MISSING",
        });
      }
      let verified = validatedByPublication.get(source.publicationId);
      if (!verified) {
        let publication = publicationCache.get(source.publicationId);
        if (!publication) {
          publication = await fetchGisPublication(source.publicationId, ownerUserId);
          publicationCache.set(source.publicationId, publication);
        }
        totalBytes += Buffer.byteLength(JSON.stringify(publication), "utf8");
        if (totalBytes > MAX_RETAINED_PUBLICATION_BYTES) {
          throw new AppError("Retained GIS publication data exceeds the supported size limit.", {
            statusCode: 413, code: "GIS_PUBLICATIONS_TOO_LARGE",
          });
        }
        verified = validateSolarPublicationDocument(publication, ownerUserId);
        validatedByPublication.set(source.publicationId, verified);
      }
      const archived = verified.cellSources.find((item) => item.criterionId === criterionId
        && item.geometryId === alternative.gisSource.geometryId && item.publicationId === source.publicationId);
      if (!archived || !exactSolarReference(source, archived)) {
        throw new AppError("A retained solar source does not match its immutable GIS publication.", {
          statusCode: 409, code: "GIS_SOLAR_SOURCE_MISMATCH",
        });
      }
    }
  }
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
  solar: "Energía solar",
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

function prunePriorGenerated(nodes, retainedCriterionIds = new Set()) {
  return nodes.flatMap((item) => {
    const children = prunePriorGenerated(item.children ?? [], retainedCriterionIds);
    if (!managed(item)) return [{ ...item, children }];
    if (item.gisSource?.criterionId && retainedCriterionIds.has(item.gisSource.criterionId)) {
      return [{ ...item, children, gisEvaluationMode: item.gisEvaluationMode ?? "objective" }];
    }
    if (!children.length) return [];
    const { gisSource: _removed, ...manualParent } = item;
    return [{ ...manualParent, children }];
  });
}

function publicationMap(publications, selection) {
  const items = new Map();
  const definitions = new Map();
  const projects = new Set();
  const solarCellSources = new Map();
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
        || previous.definition.method !== criterion.method || previous.definition.category !== criterion.category
        || previous.definition.product_id !== criterion.product_id
        || previous.solarCompatibility?.compatibility_sha256 !== publication.solarCompatibility?.[criterion.id]?.compatibility_sha256)) {
        throw new AppError("The published criterion definitions or solar compatibility signatures disagree across projects.", {
          statusCode: 409, code: "GIS_SOLAR_COMPATIBILITY_CONFLICT",
        });
      }
      if (previous) previous.publicationIds.push(publication.id);
      else definitions.set(criterion.id, {
        definition: criterion,
        publicationIds: [publication.id],
        solarCompatibility: publication.solarCompatibility?.[criterion.id] ?? null,
      });
    }
    for (const source of publication.solarCellSources ?? []) {
      const key = `${source.criterionId}:${source.geometryId}`;
      if (!SOLAR_CRITERIA[source.criterionId] || solarCellSources.has(key)) {
        throw new AppError("GIS returned ambiguous solar cell references.", { statusCode: 409, code: "GIS_SOLAR_SOURCE_AMBIGUOUS" });
      }
      solarCellSources.set(key, source);
    }
  }
  if (items.size !== selection.alternatives.length) throw new Error("GIS returned a different alternative selection.");
  return { items, definitions, solarCellSources };
}

function uniqueSolarCellSources(existing, additions, criterionId, selectedAlternatives) {
  const selectedKeys = new Set(selectedAlternatives.map((item) => `${item.projectId}:${item.geometryId}`));
  const byGeometry = new Map((existing ?? []).filter((item) => item?.criterionId === criterionId
    && selectedKeys.has(`${item.projectId}:${item.geometryId}`))
    .map((item) => [`${item.projectId}:${item.geometryId}`, item]));
  for (const item of additions) {
    const key = `${item.projectId}:${item.geometryId}`;
    if (item.criterionId === criterionId && selectedKeys.has(key) && !byGeometry.has(key)) byGeometry.set(key, item);
  }
  return [...byGeometry.values()];
}

function assertSolarWizardCompatibility(alternatives, criteria) {
  const solarCriteria = criterionLeaves(criteria).filter((criterion) => SOLAR_CRITERIA[criterion.gisSource?.criterionId]);
  const gisAlternatives = alternatives.filter((alternative) => alternative.gisSource?.provider === provider);
  for (const criterion of solarCriteria) {
    const sources = criterion.gisSource.cellSources ?? [];
    const seen = new Set();
    const signatures = new Set();
    for (const alternative of gisAlternatives) {
      const geometryId = alternative.gisSource.geometryId;
      const matches = sources.filter((source) => source.geometryId === geometryId);
      if (matches.length !== 1) {
        throw new AppError("The resulting GIS selection lacks one exact solar source for an alternative. Re-select or replace the solar criterion.", {
          statusCode: 409, code: "GIS_SOLAR_CELL_SOURCE_MISSING",
        });
      }
      const source = matches[0];
      const alternativePublications = alternative.gisSource.publicationIds ?? [alternative.gisSource.publicationId];
      const criterionPublications = criterion.gisSource.publicationIds ?? [criterion.gisSource.publicationId];
      if (!alternativePublications.includes(source.publicationId) || !criterionPublications.includes(source.publicationId)
        || source.productId !== SOLAR_CRITERIA[criterion.gisSource.criterionId].productId
        || !GEOMETRY_FINGERPRINT_RE.test(source.geometryFingerprint || "")
        || !GEOMETRY_FINGERPRINT_RE.test(source.solarGeometryFingerprint || "")
        || !GEOMETRY_FINGERPRINT_RE.test(source.executionFingerprint || "")
        || !GEOMETRY_FINGERPRINT_RE.test(source.contentFingerprint || "")
        || !GEOMETRY_FINGERPRINT_RE.test(source.compatibilitySha256 || "")
        || seen.has(geometryId)) {
        throw new AppError("The resulting GIS selection contains an incompatible or ambiguous solar source.", {
          statusCode: 409, code: "GIS_SOLAR_COMPATIBILITY_CONFLICT",
        });
      }
      seen.add(geometryId);
      signatures.add(source.compatibilitySha256);
    }
    if (signatures.size > 1) {
      throw new AppError("The resulting GIS selection combines incompatible solar products or raster identities.", {
        statusCode: 409, code: "GIS_SOLAR_COMPATIBILITY_CONFLICT",
      });
    }
  }
}

export function mergePreparedGisSelection(wizard, selection, publications, mode) {
  const { items, definitions, solarCellSources } = publicationMap(publications, selection);
  const oldAlternatives = wizard.alternatives ?? [];
  const oldCriteria = wizard.criteria ?? [];
  const oldGeneratedAlternatives = new Map(oldAlternatives.filter(managed).map((item) => [item.gisSource.geometryId, item]));
  const allCriteria = [];
  const collectCriteria = (nodes) => nodes.forEach((item) => {
    allCriteria.push(item);
    collectCriteria(item.children ?? []);
  });
  collectCriteria(oldCriteria);
  const oldGeneratedCriteria = new Map(allCriteria.filter((item) => managed(item) && item.gisSource?.criterionId)
    .map((item) => [item.gisSource.criterionId, item]));
  const oldSourceCriteria = new Map(allCriteria
    .filter((item) => item.gisSource?.provider === provider && item.gisSource.criterionId)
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

  const baseCriteria = mode === "replace" ? prunePriorGenerated(oldCriteria, new Set(selection.criteria)) : [...oldCriteria];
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
  const capability = wizard.selectedModel?.objectiveValueCapabilities;
  const defaultGisMode = wizard.inputContractVersion !== 2 || (capability?.executionEnabled === true
    && capability.inputContractVersions?.includes(2)
    && capability.evaluationStructureKeys?.includes(wizard.selectedModel?.evaluationStructureKey))
    ? "objective" : "expert";
  const selectedCriterionIds = new Set(selection.criteria);
  const updateCriteria = (nodes) => nodes.map((item) => {
    const id = item.gisSource?.criterionId;
    const children = Array.isArray(item.children) ? updateCriteria(item.children) : item.children;
    if (item.gisSource?.provider !== provider || !selectedCriterionIds.has(id)) {
      return children !== item.children ? { ...item, children } : item;
    }
    pending.delete(id);
    const retainedPublications = item.gisSource.publicationIds ?? [item.gisSource.publicationId];
    const additions = missingCriterionPublicationIds(item);
    const nextPublicationIds = mode === "replace"
      ? [...new Set(selection.alternatives.map((reference) => currentPublicationByGeometry.get(reference.geometryId)))]
      : appendPublicationIds([item.gisSource.publicationId, ...retainedPublications], additions);
    const nextSolarCellSources = SOLAR_CRITERIA[id]
      ? (mode === "replace"
        ? selection.alternatives.map((reference) => solarCellSources.get(`${id}:${reference.geometryId}`)).filter(Boolean)
        : uniqueSolarCellSources(
          item.gisSource.cellSources,
          selection.alternatives.map((reference) => solarCellSources.get(`${id}:${reference.geometryId}`)).filter(Boolean),
          id,
          selection.alternatives,
        ))
      : undefined;
    return {
      ...item,
      ...(Array.isArray(item.children) ? { children } : {}),
      gisEvaluationMode: item.gisEvaluationMode ?? item.evaluationMode ?? defaultGisMode,
      gisSource: {
        ...item.gisSource,
        ...(mode === "replace" ? { publicationId: nextPublicationIds[0] } : {}),
        publicationIds: nextPublicationIds,
        ...(SOLAR_CRITERIA[id] ? { cellSources: nextSolarCellSources } : {}),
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
      gisEvaluationMode: previous?.gisEvaluationMode ?? previous?.evaluationMode ?? defaultGisMode,
      gisSource: {
        provider, draftManaged: true, publicationId: publicationIds[0], publicationIds, criterionId: id,
        categoryId: definition.category,
        ...(SOLAR_CRITERIA[id] ? { cellSources: selection.alternatives
          .map((reference) => solarCellSources.get(`${id}:${reference.geometryId}`)).filter(Boolean) } : {}),
      },
    });
  }
  if (supportsHierarchicalCriteria(wizard)) {
    const hierarchicalCriteria = createCategoryHierarchy(criteria, definitions);
    if (parentWeightingAvailable(hierarchicalCriteria)) criteria = hierarchicalCriteria;
  }
  if (wizard.inputContractVersion === 2) {
    const normalizeModes = (nodes) => nodes.map((node) => {
      const { gisEvaluationMode, evaluationMode, ...rest } = node;
      const children = normalizeModes(node.children ?? []);
      return {
        ...rest, children,
        ...(children.length ? {} : {
          evaluationMode: node.gisSource?.criterionId ? evaluationMode ?? gisEvaluationMode ?? defaultGisMode : "expert",
        }),
      };
    });
    criteria = normalizeModes(criteria);
  }
  if (wizard.selectedModel?.isMultiCriteria === false && criterionLeaves(criteria).length > 1) {
    throw createBadRequestError("The selected model supports one criterion. Reduce the criteria or change the model in DSS.");
  }
  assertSolarWizardCompatibility(alternatives, criteria);
  const activeStep = wizard.selectedModel && (!wizard.activeStep || wizard.activeStep <= 1) ? 1 : (wizard.activeStep ?? 0);
  return {
    wizard: { draftVersion: 1, ...wizard, activeStep, alternatives, criteria },
    gis: { ...selection, alternatives: assignedAlternatives },
  };
}

export async function generateIssueDraft({
  id, owner, version, mode, sessionId, preparationFingerprint, publish = publishPreparedGisSelection,
}) {
  const draft = await getDraft(id, owner);
  if (draft.state !== "active") throw draftConflict();
  const idempotentSolarMatch = !draft.lastGeneration?.preparationFingerprint
    ? preparationFingerprint === undefined
    : preparationFingerprint === draft.lastGeneration.preparationFingerprint;
  if (draft.version === version + 1 && draft.lastGeneration?.version === version
    && draft.lastGeneration?.mode === mode && idempotentSolarMatch) return draft;
  if (draft.version !== version) throw draftConflict();
  const selection = { ...draft.gis, criteria: draft.gis?.criteria ?? [] };
  if (selection.step !== 2 || !selection.alternatives?.length) throw createBadRequestError("Review at least one GIS alternative before generating.");
  if (!["append", "replace"].includes(mode)) throw createBadRequestError("Choose how to apply the GIS selection.");
  const solarSelected = selection.criteria.some((criterionId) => SOLAR_CRITERION_IDS.has(criterionId));
  const criteriaSelected = selection.criteria.length > 0;
  if (criteriaSelected && !PREPARATION_FINGERPRINT_RE.test(String(preparationFingerprint || ""))) {
    throw new AppError("The exact reviewed GIS preparation fingerprint is required.", {
      statusCode: 400, code: "GIS_PREPARATION_FINGERPRINT_INVALID",
    });
  }
  if (criteriaSelected && !isCurrentPreparationReview(draft, sessionId)) {
    throw new AppError("Review the exact GIS preview again before generating this selection.", {
      statusCode: 409, code: "GIS_PREPARATION_NOT_REVIEWED",
    });
  }
  if (criteriaSelected && draft.gis.reviewedPreparation.fingerprint !== preparationFingerprint) {
    throw new AppError("The reviewed GIS preparation changed. Refresh and review the exact preview again.", {
      statusCode: 409, code: "GIS_PREPARATION_CHANGED",
    });
  }
  if (solarSelected && draft.gis.reviewedPreparation?.solarEligibility?.eligible !== true) {
    throw new AppError("The selected solar criteria are not publishable for every GIS alternative.", {
      statusCode: 422, code: "GIS_SOLAR_NOT_PUBLISHABLE",
    });
  }
  const objectiveSelected = selection.criteria.some((criterionId) => !SOLAR_CRITERION_IDS.has(criterionId));
  if (objectiveSelected && draft.gis.reviewedPreparation?.objectiveEligibility?.eligible !== true) {
    throw new AppError("Uno o más criterios geométricos o topográficos no pueden evaluarse en todas las alternativas. Retira el criterio afectado o resuelve su limitación y revisa de nuevo.", {
      statusCode: 422, code: "GIS_OBJECTIVE_NOT_PUBLISHABLE",
    });
  }
  let preparedWizard = draft.wizard;
  const retainedPublications = new Map();
  if (mode === "append") {
    try {
      const hydrated = await hydratePreviousGeometrySnapshots(draft.wizard, selection, owner);
      preparedWizard = hydrated.wizard;
      for (const [publicationId, publication] of hydrated.publications) retainedPublications.set(publicationId, publication);
      await validateRetainedSolarSources(preparedWizard, owner, retainedPublications);
    } catch (error) {
      if (error instanceof AppError) throw error;
      const code = error?.code || "GIS_UNAVAILABLE";
      const statusCode = code === "PUBLICATION_NOT_FOUND" ? 412 : 502;
      throw new AppError(statusCode === 412
        ? "The existing GIS publication could not be verified. Replace the GIS selection before continuing."
        : "The GIS service could not verify the retained GIS sources. Retry the same draft.",
      { statusCode, code: statusCode === 412 ? "GIS_GEOMETRY_SNAPSHOT_UNVERIFIED" : code });
    }
  }
  let published;
  try {
    published = await publish(draft, owner, criteriaSelected ? preparationFingerprint : undefined);
  } catch (error) {
    const statusCode = [404, 409, 412, 413, 422].includes(error.status) ? error.status : 502;
    throw new AppError(statusCode === 502 ? "The GIS service could not publish the selection. Retry the same draft." : error.message,
      { statusCode, code: error.code || "GIS_UNAVAILABLE" });
  }
  const { wizard, gis } = mergePreparedGisSelection(preparedWizard, selection, published, mode);
  if (Buffer.byteLength(JSON.stringify(wizard), "utf8") > 70_000) {
    throw new AppError("The resulting wizard exceeds its supported size.", { statusCode: 413, code: "DRAFT_RESULT_TOO_LARGE" });
  }
  const compareAndSet = { ...draftFilter(id, owner), state: "active", version };
  if (criteriaSelected) {
    compareAndSet["gis.reviewedPreparation.fingerprint"] = preparationFingerprint;
    compareAndSet["gis.reviewedPreparation.draftVersion"] = version;
    compareAndSet["gis.reviewedPreparation.sessionBindingHash"] = createHash("sha256").update(String(sessionId || "")).digest("hex");
  }
  const lastGeneration = {
    version,
    mode,
    selectionFingerprint: createGisSelectionFingerprint(gis),
    ...(criteriaSelected ? { preparationFingerprint } : {}),
  };
  const updated = await IssueDraft.findOneAndUpdate(
    compareAndSet,
    { $set: { wizard, gis, submission: null, lastGeneration }, $inc: { version: 1 } },
    { returnDocument: "after" },
  ).lean();
  if (updated) return updated;
  const latest = await getDraft(id, owner);
  if (latest.state === "active" && latest.version === version + 1
    && latest.lastGeneration?.version === version && latest.lastGeneration?.mode === mode
    && (!criteriaSelected || latest.lastGeneration?.preparationFingerprint === preparationFingerprint)) return latest;
  throw draftConflict();
}
