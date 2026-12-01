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
  const productionSources = process.env.NODE_ENV !== "development";
  if (process.env.GIS_INTEGRATION_ENABLED !== "true" || (productionSources
    && (!process.env.GIS_SERVICE_URL || !process.env.GIS_SERVICE_TOKEN))) {
    throwIntegrationError(403, "GIS_INTEGRATION_DISABLED", "GIS source verification is disabled.");
  }

  const publicationIds = [...new Set([
    ...alternativeSources.flatMap((item) => item.gisSource.publicationIds ?? [item.gisSource.publicationId]),
    ...criterionSources.flatMap((item) => item.gisSource.publicationIds ?? [item.gisSource.publicationId]),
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

  if (productionSources && [...publications.values()].some((publication) => publication.source?.kind !== "issue_preparation")) {
    throwIntegrationError(403, "GIS_INTEGRATION_DISABLED", "Legacy GIS imports are available only in local development.");
  }

  const alternatives = alternativeSources.map((alternative) => {
    const publication = publications.get(alternative.gisSource.publicationId);
    const geometry = publication.comparison.alternatives.find((item) => item?.geometry_id === alternative.gisSource.geometryId);
    if (!geometry) throwIntegrationError(422, "GIS_GEOMETRY_NOT_FOUND", "A selected GIS geometry is missing from its publication.");
    if (publication.source?.kind === "issue_preparation" && (
      !geometry.geometry_snapshot || geometry.geometry_snapshot.type !== geometry.geometry_type
      || !Array.isArray(geometry.geometry_snapshot.coordinates)
      || !Number.isInteger(geometry.geometry_revision) || geometry.geometry_revision < 1
      || !/^[a-f0-9]{64}$/.test(geometry.geometry_fingerprint || "")
      || !GIS_PUBLICATION_UUID_RE.test(publication.source?.project_id || "")
    )) throwIntegrationError(422, "GIS_SNAPSHOT_INVALID", "A geographic snapshot is incomplete or could not be verified.");
    return {
      draftId: alternative.draftId,
      publicationId: publication.id,
      geometryId: geometry.geometry_id,
      sourceName: String(geometry.name || alternative.name),
      projectId: publication.source?.project_id ?? null,
      geometryType: geometry.geometry_type ?? null,
      geometryRevision: geometry.geometry_revision ?? null,
      geometryFingerprint: geometry.geometry_fingerprint ?? null,
    };
  });
  const alternativeSnapshotByDraftId = new Map(alternatives.map((alternative) => [alternative.draftId, alternative]));

  const criteria = criterionSources.map((criterion) => {
    const publication = publications.get(criterion.gisSource.publicationId);
    const sourceCriterion = publication.criteria.find((item) => item?.id === criterion.gisSource.criterionId);
    if (!sourceCriterion) throwIntegrationError(422, "GIS_CRITERION_NOT_FOUND", "A selected GIS criterion is missing from its publication.");
    const scope = criterion.gisSource.publicationIds ?? [publication.id];
    const compatible = new Set(scope.map((id) => {
      const candidate = publications.get(id)?.criteria.find((item) => item?.id === sourceCriterion.id);
      if (!candidate || candidate.unit !== sourceCriterion.unit || candidate.definition_version !== sourceCriterion.definition_version
        || candidate.method !== sourceCriterion.method) {
        throwIntegrationError(422, "GIS_CRITERION_SCOPE_MISMATCH", "GIS criterion definitions disagree across the selected publications.");
      }
      return id;
    }));
    const values = input.normalizedAlternatives.map((alternative) => {
      const alternativePublicationIds = alternative.gisSource?.publicationIds
        ?? [alternative.gisSource?.publicationId].filter(Boolean);
      const expectedSnapshot = alternativeSnapshotByDraftId.get(alternative.draftId);
      let selectedCell = null;
      let selectedPublication = null;
      let selectedAlternative = null;
      let fallbackCell = null;
      let fallbackPublication = null;
      let fallbackAlternative = null;
      for (const publicationId of alternativePublicationIds) {
        if (!compatible.has(publicationId)) continue;
        const candidatePublication = publications.get(publicationId);
        const candidateAlternative = candidatePublication?.comparison.alternatives
          .find((item) => item?.geometry_id === alternative.gisSource.geometryId) ?? null;
        const candidateGeometryRevision = candidateAlternative?.geometry_revision ?? null;
        const candidateGeometryFingerprint = candidateAlternative?.geometry_fingerprint ?? null;
        if (!candidateAlternative || !expectedSnapshot
          || candidateGeometryRevision !== expectedSnapshot.geometryRevision
          || candidateGeometryFingerprint !== expectedSnapshot.geometryFingerprint) continue;
        const candidateCell = getCriterionCell(candidateAlternative, sourceCriterion.id);
        const provenance = candidateCell?.provenance;
        if (provenance && ((provenance.geometry_revision != null
          && provenance.geometry_revision !== expectedSnapshot.geometryRevision)
          || (provenance.geometry_fingerprint != null
            && provenance.geometry_fingerprint !== expectedSnapshot.geometryFingerprint))) continue;
        if (!fallbackAlternative) {
          fallbackCell = candidateCell;
          fallbackPublication = candidatePublication;
          fallbackAlternative = candidateAlternative;
        }
        const available = candidateCell?.status === "available"
          && typeof candidateCell.value === "number" && Number.isFinite(candidateCell.value);
        if (available) {
          selectedCell = candidateCell;
          selectedPublication = candidatePublication;
          selectedAlternative = candidateAlternative;
          break;
        }
      }
      const cell = selectedCell ?? fallbackCell;
      const alternativePublication = selectedPublication ?? fallbackPublication;
      const sourceAlternative = selectedAlternative ?? fallbackAlternative;
      const isAvailable = cell?.status === "available" && typeof cell.value === "number" && Number.isFinite(cell.value);
      const retainNumericReference = ["available", "partial_data"].includes(cell?.status)
        && typeof cell.value === "number" && Number.isFinite(cell.value);
      return {
        draftId: alternative.draftId || null,
        value: retainNumericReference ? cell.value : null,
        status: isAvailable ? "available" : (cell?.status || "missing_source"),
        unit: String(cell?.unit || sourceCriterion.unit || ""),
        geometryId: sourceAlternative?.geometry_id || null,
        publicationId: sourceAlternative ? alternativePublication.id : null,
        ...(cell?.provenance && { provenance: {
          method: cell.provenance.method,
          definitionVersion: cell.definition_version,
          analysisId: cell.provenance.analysis_uuid,
          analysisResultFingerprint: cell.provenance.analysis_result_fingerprint,
          analysisSchemaVersion: cell.provenance.analysis_schema_version,
          analysisAlgorithmVersion: cell.provenance.analysis_algorithm_version,
          calculatedAt: cell.provenance.calculated_at,
          geometryRevision: cell.provenance.geometry_revision,
          geometryFingerprint: cell.provenance.geometry_fingerprint,
          source: cell.provenance.source,
          resolutionM: cell.provenance.resolution_m,
          crs: cell.provenance.crs,
          dataStatus: cell.provenance.data_status,
          quality: cell.provenance.quality,
          warnings: cell.provenance.warnings,
          comparability: cell.provenance.comparability,
        } }),
      };
    });
    return {
      draftId: criterion.id,
      publicationId: publication.id,
      criterionId: sourceCriterion.id,
      publicationIds: scope,
      sourceName: String(sourceCriterion.name || criterion.name),
      sourceDescription: String(sourceCriterion.description || ""),
      unit: String(sourceCriterion.unit || ""),
      definitionAvailable: sourceCriterion.definition_available !== false,
      values,
    };
  });

  return { provider: "cretevalley-gis", publicationIds, alternatives, criteria };
};
