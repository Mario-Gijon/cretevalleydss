import { AppError, createBadRequestError } from "../../utils/common/errors.js";
import { fetchGisPublication, GIS_PUBLICATION_UUID_RE } from "./gisPublicationClient.js";

const MAX_COMBINED_PUBLICATION_BYTES = 8 * 1024 * 1024;

const flattenCriterionLeaves = (nodes, result = []) => {
  for (const node of nodes || []) {
    if (node.children.length === 0) result.push(node);
    else flattenCriterionLeaves(node.children, result);
  }
  return result;
};

const getCriterionCell = (alternative, criterionId) =>
  (Array.isArray(alternative?.cells) ? alternative.cells : [])
    .find((cell) => cell?.criterion_id === criterionId) || null;

const throwIntegrationError = (statusCode, code, message) => {
  throw new AppError(message, { statusCode, code, field: "gisSource" });
};

export const resolveGisIssueSourcesOrThrow = async ({ input, ownerUserId }) => {
  const alternativeSources = input.normalizedAlternatives.filter((alternative) => alternative.gisSource);
  const criterionSources = flattenCriterionLeaves(input.criteria).filter((criterion) => criterion.gisSource);
  if (alternativeSources.length === 0 && criterionSources.length === 0) return null;
  if (process.env.NODE_ENV !== "development" || process.env.GIS_INTEGRATION_ENABLED !== "true") {
    throwIntegrationError(403, "GIS_INTEGRATION_DISABLED", "GIS sourced criteria are available only in local development.");
  }

  const publicationIds = [...new Set([
    ...alternativeSources.map((item) => item.gisSource.publicationId),
    ...criterionSources.map((item) => item.gisSource.publicationId),
  ])];
  if (publicationIds.some((id) => !GIS_PUBLICATION_UUID_RE.test(id))) {
    throw createBadRequestError("GIS publication reference is invalid", { field: "gisSource" });
  }

  const publications = new Map();
  try {
    let combinedBytes = 0;
    for (const id of publicationIds) {
      const publication = await fetchGisPublication(id, ownerUserId);
      combinedBytes += Buffer.byteLength(JSON.stringify(publication), "utf8");
      if (combinedBytes > MAX_COMBINED_PUBLICATION_BYTES) {
        throw Object.assign(new Error("Combined GIS publication data exceeds the supported request size."), { code: "PUBLICATIONS_TOO_LARGE" });
      }
      publications.set(id, publication);
    }
  } catch (error) {
    if (error?.code === "PUBLICATION_NOT_FOUND") throwIntegrationError(422, error.code, "A referenced GIS publication no longer exists.");
    if (error?.code === "PUBLICATION_INVALID") throwIntegrationError(422, error.code, "A referenced GIS publication has an unsupported format.");
    if (error?.code === "PUBLICATION_TOO_LARGE") throwIntegrationError(502, error.code, "A GIS publication exceeds the supported 6 MiB response limit.");
    if (error?.code === "PUBLICATIONS_TOO_LARGE") throwIntegrationError(413, error.code, "The combined GIS publication responses exceed the supported 8 MiB limit.");
    throwIntegrationError(502, error?.code || "GIS_UNAVAILABLE", "The GIS service could not verify the selected publication.");
  }

  const alternatives = alternativeSources.map((alternative) => {
    const publication = publications.get(alternative.gisSource.publicationId);
    const geometry = publication.comparison.alternatives.find((item) => item?.geometry_id === alternative.gisSource.geometryId);
    if (!geometry) throwIntegrationError(422, "GIS_GEOMETRY_NOT_FOUND", "A selected GIS geometry is missing from its publication.");
    return {
      draftId: alternative.draftId,
      publicationId: publication.id,
      geometryId: geometry.geometry_id,
      sourceName: String(geometry.name || alternative.name),
    };
  });

  const criteria = criterionSources.map((criterion) => {
    const publication = publications.get(criterion.gisSource.publicationId);
    const sourceCriterion = publication.criteria.find((item) => item?.id === criterion.gisSource.criterionId);
    if (!sourceCriterion) throwIntegrationError(422, "GIS_CRITERION_NOT_FOUND", "A selected GIS criterion is missing from its publication.");
    const values = input.normalizedAlternatives.map((alternative) => {
      const sourceAlternative = alternative.gisSource?.publicationId === publication.id
        ? publication.comparison.alternatives.find((item) => item?.geometry_id === alternative.gisSource.geometryId)
        : null;
      const cell = sourceAlternative ? getCriterionCell(sourceAlternative, sourceCriterion.id) : null;
      const isAvailable = cell?.status === "available" && typeof cell.value === "number" && Number.isFinite(cell.value);
      return {
        draftId: alternative.draftId || null,
        value: isAvailable ? cell.value : null,
        status: isAvailable ? "available" : (cell?.status || "missing_source"),
        unit: String(cell?.unit || sourceCriterion.unit || ""),
        geometryId: sourceAlternative?.geometry_id || null,
      };
    });
    return {
      draftId: criterion.id,
      publicationId: publication.id,
      criterionId: sourceCriterion.id,
      sourceName: String(sourceCriterion.name || criterion.name),
      sourceDescription: String(sourceCriterion.description || ""),
      unit: String(sourceCriterion.unit || ""),
      definitionAvailable: sourceCriterion.definition_available !== false,
      values,
    };
  });

  return { provider: "cretevalley-gis", publicationIds, alternatives, criteria };
};
