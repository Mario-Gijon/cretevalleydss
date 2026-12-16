import { AppError, createBadRequestError } from "../../utils/common/errors.js";
import { fetchGisPublication, GIS_PUBLICATION_UUID_RE } from "./gisPublicationClient.js";
import { SOLAR_CRITERIA, validateSolarPublicationDocument } from "./solarPublicationContract.js";

const MAX_COMBINED_PUBLICATION_BYTES = 8 * 1024 * 1024;
const SHA_RE = /^[a-f0-9]{64}$/;
const OBJECTIVE_PUBLICATION_SCHEMA = "objective-comparison-publication-1.3";
const OBJECTIVE_CATALOG_VERSION = "objective-criteria-1.1.0";
const OBJECTIVE_POLICY_VERSION = "objective-evaluation-policy-1.0.0";
const OBJECTIVE_POLICIES = Object.freeze({
  "geometry-area-ha": ["geometry-area-geometry-only-v1", false, false, 0, false],
  "geometry-perimeter-m": ["geometry-perimeter-geometry-only-v1", false, false, 0, false],
  "elevation-minimum-m": ["elevation-observed-extrema-v1", true, true, 2, false],
  "elevation-maximum-m": ["elevation-observed-extrema-v1", true, true, 2, false],
  "elevation-mean-m": ["elevation-mean-native-resolution-v1", true, true, 1, false],
  "elevation-standard-deviation-m": ["elevation-variability-v1", true, true, 2, false],
  "elevation-maximum-relief-m": ["elevation-relief-v1", true, true, 2, false],
  "slope-minimum-percent": ["slope-observed-extrema-v1", true, true, 2, false],
  "slope-maximum-percent": ["slope-observed-extrema-v1", true, true, 2, false],
  "slope-mean-percent": ["slope-mean-native-resolution-v1", true, true, 1, false],
  "slope-standard-deviation-percent": ["slope-variability-v1", true, true, 2, false],
  "slope-up-to-5-percent": ["slope-distribution-v1", true, true, 2, false],
  "slope-up-to-15-percent": ["slope-distribution-v1", true, true, 2, false],
  "slope-up-to-30-percent": ["slope-distribution-v1", true, true, 2, false],
  "slope-over-60-percent": ["slope-distribution-v1", true, true, 2, false],
  "aspect-north-percent": ["aspect-directional-distribution-v1", true, true, 2, true],
  "aspect-east-percent": ["aspect-directional-distribution-v1", true, true, 2, true],
  "aspect-south-percent": ["aspect-directional-distribution-v1", true, true, 2, true],
  "aspect-west-percent": ["aspect-directional-distribution-v1", true, true, 2, true],
  "aspect-southern-quadrants-percent": ["aspect-directional-distribution-v1", true, true, 2, true],
  "aspect-flat-percent": ["aspect-flat-proportion-v1", true, true, 2, false],
});

const flattenCriterionSources = (nodes, result = []) => {
  for (const node of nodes || []) {
    if (node?.gisSource) result.push(node);
    flattenCriterionSources(node.children, result);
  }
  return result;
};

const getCriterionCell = (alternative, criterionId) =>
  (Array.isArray(alternative?.cells) ? alternative.cells : [])
    .find((cell) => cell?.criterion_id === criterionId) || null;

const throwIntegrationError = (statusCode, code, message) => {
  throw new AppError(message, { statusCode, code, field: "gisSource" });
};

const isFiniteNumber = (value) => typeof value === "number" && Number.isFinite(value);
const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

function validateObjectivePolicyPublication(publication, ownerUserId) {
  if (publication?.publication_schema_version !== OBJECTIVE_PUBLICATION_SCHEMA) return;
  const identity = publication.preparation_identity;
  if (publication.source?.kind === "issue_preparation" && (!identity
    || identity.format_version !== "issue-preparation-sha256-v2"
    || identity.algorithm !== "sha256-canonical-json-v1"
    || identity.objective_policy_version !== OBJECTIVE_POLICY_VERSION
    || identity.catalog_versions?.objective !== OBJECTIVE_CATALOG_VERSION
    || String(identity.actor_user_id).toLowerCase() !== String(ownerUserId).toLowerCase()
    || !SHA_RE.test(String(identity.fingerprint || "")))) {
    throw Object.assign(new Error("GIS publication policy identity is invalid."), { code: "PUBLICATION_INVALID" });
  }
  if (publication.comparison?.catalog_version !== OBJECTIVE_CATALOG_VERSION
    || !Array.isArray(publication.criteria) || !Array.isArray(publication.comparison?.alternatives)) {
    throw Object.assign(new Error("GIS publication objective policy is missing."), { code: "PUBLICATION_INVALID" });
  }
  for (const criterion of publication.criteria) {
    const policy = criterion?.eligibility_policy;
    if (!policy && Object.hasOwn(SOLAR_CRITERIA, criterion?.id)) continue; // Solar uses its separate immutable snapshot contract.
    const expected = OBJECTIVE_POLICIES[criterion.id];
    if (!expected || typeof criterion.unit !== "string"
      || policy.policy_id !== expected[0] || policy.policy_version !== OBJECTIVE_POLICY_VERSION
      || policy.requires_analysis !== expected[1] || policy.requires_complete_valid_footprint !== expected[2]
      || policy.minimum_valid_samples !== expected[3] || policy.requires_directional_samples !== expected[4]
      || criterion.definition_version !== "1.0.0") {
      throw Object.assign(new Error("GIS objective policy definition is invalid."), { code: "PUBLICATION_INVALID" });
    }
    for (const alternative of publication.comparison.alternatives) {
      const cell = getCriterionCell(alternative, criterion.id);
      const referenceValue = cell?.reference_value;
      if (!cell || cell.eligibility_policy_id !== policy.policy_id
        || cell.eligibility_policy_version !== OBJECTIVE_POLICY_VERSION
        || cell.unit !== criterion.unit || cell.value !== referenceValue
        || !(referenceValue === null || isFiniteNumber(referenceValue))
        || typeof cell.evaluation_eligible !== "boolean"
        || !(cell.evaluation_value === null || isFiniteNumber(cell.evaluation_value))
        || typeof cell.evaluation_reason !== "string" && cell.evaluation_reason !== null
        || !["available", "partial_data", "pending", "insufficient_data", "incompatible", "not_applicable"].includes(cell.status)
        || typeof cell.data_status !== "string"
        || !["comparable", "incompatible", "not_assessed"].includes(cell.comparability?.state)
        || (cell.evaluation_eligible && (cell.status !== "available" || cell.data_status !== "available"
          || cell.comparability.state !== "comparable" || !isFiniteNumber(cell.evaluation_value)
          || cell.evaluation_value !== referenceValue))
        || (!cell.evaluation_eligible && cell.evaluation_value !== null)) {
        throw Object.assign(new Error("GIS objective cell is inconsistent with its published policy."), { code: "PUBLICATION_INVALID" });
      }
      if (cell.evaluation_eligible) {
        const samples = cell.representativeness?.sample_count;
        const quality = cell.quality;
        if (policy.requires_analysis && (!isRecord(quality) || quality.coverage_state !== "complete"
          || !Number.isSafeInteger(samples) || samples < policy.minimum_valid_samples
          || (policy.requires_directional_samples && (!Number.isSafeInteger(quality.direction_pixel_count)
            || quality.direction_pixel_count < 1)))) {
          throw Object.assign(new Error("GIS objective eligibility lacks sufficient coverage or samples."), { code: "PUBLICATION_INVALID" });
        }
      }
    }
  }
}

const SOLAR_REFERENCE_FIELDS = [
  "criterionId", "geometryId", "publicationId", "preparationFingerprint", "snapshotId", "projectId",
  "geometryRevision", "geometryFingerprintFormat", "geometryFingerprint", "solarGeometryFingerprintFormat",
  "solarGeometryFingerprint", "executionFingerprint", "contentFingerprint", "compatibilitySha256", "productId",
];

function sameSolarCellReference(supplied, verified) {
  return SOLAR_REFERENCE_FIELDS.every((field) => supplied?.[field] === verified?.[field]);
}

export function solarReferenceMatchesFrozenGeometry({ reference, expectedSnapshot, publication, alternative }) {
  return Boolean(expectedSnapshot && publication && alternative
    && reference?.projectId === expectedSnapshot.projectId
    && reference?.geometryId === expectedSnapshot.geometryId
    && reference?.geometryRevision === expectedSnapshot.geometryRevision
    && reference?.geometryFingerprintFormat === "sha256-postgis-ewkb-v1"
    && reference?.geometryFingerprint === expectedSnapshot.geometryFingerprint
    && publication.source?.project_id === expectedSnapshot.projectId
    && alternative.geometry_id === expectedSnapshot.geometryId
    && alternative.geometry_revision === expectedSnapshot.geometryRevision
    && alternative.geometry_fingerprint === expectedSnapshot.geometryFingerprint);
}

export const resolveGisIssueSourcesOrThrow = async ({ input, ownerUserId }) => {
  const alternativeSources = input.normalizedAlternatives.filter((alternative) => alternative.gisSource);
  const criterionSources = flattenCriterionSources(input.criteria);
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
  const solarDocuments = new Map();
  try {
    let combinedBytes = 0;
    for (const id of publicationIds) {
      const publication = await fetchGisPublication(id, ownerUserId);
      combinedBytes += Buffer.byteLength(JSON.stringify(publication), "utf8");
      if (combinedBytes > MAX_COMBINED_PUBLICATION_BYTES) {
        throw Object.assign(new Error("Combined GIS publication data exceeds the supported request size."), { code: "PUBLICATIONS_TOO_LARGE" });
      }
      const schema = publication.publication_schema_version;
      if (schema && !["objective-comparison-publication-1.1", "objective-comparison-publication-1.2", OBJECTIVE_PUBLICATION_SCHEMA].includes(schema)) {
        throw Object.assign(new Error("Unsupported GIS publication version."), { code: "PUBLICATION_INVALID" });
      }
      if (publication.source?.kind === "issue_preparation" && !schema) {
        throw Object.assign(new Error("GIS Issue publication version is missing."), { code: "PUBLICATION_INVALID" });
      }
      const hasSolarCriteria = publication.criteria?.some((item) => Object.hasOwn(SOLAR_CRITERIA, item?.id));
      if (schema === "objective-comparison-publication-1.2" || (schema === OBJECTIVE_PUBLICATION_SCHEMA && hasSolarCriteria)) {
        solarDocuments.set(id, validateSolarPublicationDocument(publication, ownerUserId));
      }
      validateObjectivePolicyPublication(publication, ownerUserId);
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
    if (SOLAR_CRITERIA[sourceCriterion.id]) {
      const solarDefinition = SOLAR_CRITERIA[sourceCriterion.id];
      const scope = criterion.gisSource.publicationIds ?? [publication.id];
      if (sourceCriterion.product_id !== solarDefinition.productId || sourceCriterion.unit !== "kWh/m²/year"
        || !Array.isArray(criterion.gisSource.cellSources)) {
        throwIntegrationError(422, "GIS_SOLAR_SOURCE_INVALID", "A solar criterion is missing its exact published cell references.");
      }
      const cellSources = criterion.gisSource.cellSources;
      const geometrySourceIds = new Set(alternativeSources.map((item) => item.gisSource.geometryId));
      const refsByGeometry = new Map();
      for (const reference of cellSources) {
        if (reference.criterionId !== sourceCriterion.id || !geometrySourceIds.has(reference.geometryId)
          || !scope.includes(reference.publicationId) || !publications.has(reference.publicationId)) {
          throwIntegrationError(422, "GIS_SOLAR_SOURCE_INVALID", "A solar cell reference is outside the verified Issue selection.");
        }
        const refs = refsByGeometry.get(reference.geometryId) ?? [];
        refs.push(reference);
        refsByGeometry.set(reference.geometryId, refs);
      }
      const signatures = new Set();
      const values = input.normalizedAlternatives.map((alternative) => {
        if (!alternative.gisSource) {
          return { draftId: alternative.draftId || null, value: null, status: "missing_source", unit: sourceCriterion.unit };
        }
        const geometryId = alternative.gisSource.geometryId;
        const references = refsByGeometry.get(geometryId) ?? [];
        if (references.length !== 1) {
          throwIntegrationError(409, references.length ? "GIS_SOLAR_SOURCE_AMBIGUOUS" : "GIS_SOLAR_CELL_SOURCE_MISSING",
            "A solar criterion must have one exact frozen source for each GIS alternative.");
        }
        const reference = references[0];
        const expectedSnapshot = alternativeSnapshotByDraftId.get(alternative.draftId);
        const alternativePublicationIds = alternative.gisSource.publicationIds
          ?? [alternative.gisSource.publicationId].filter(Boolean);
        if (!alternativePublicationIds.includes(reference.publicationId)) {
          throwIntegrationError(409, "GIS_SOLAR_SOURCE_AMBIGUOUS", "The selected solar publication is not linked to this GIS alternative.");
        }
        const candidatePublication = publications.get(reference.publicationId);
        const verified = solarDocuments.get(reference.publicationId);
        const candidateAlternative = candidatePublication?.comparison.alternatives
          .find((item) => item?.geometry_id === geometryId);
        if (!solarReferenceMatchesFrozenGeometry({
          reference, expectedSnapshot, publication: candidatePublication, alternative: candidateAlternative,
        })) {
          throwIntegrationError(422, "GIS_SOLAR_GEOMETRY_MISMATCH", "A solar publication does not match the frozen Issue geometry revision.");
        }
        const exact = verified?.cellSources.find((item) => item.criterionId === sourceCriterion.id
          && item.geometryId === geometryId && item.publicationId === reference.publicationId);
        if (!candidatePublication || !exact || !sameSolarCellReference(reference, exact)) {
          throwIntegrationError(422, "GIS_SOLAR_SOURCE_MISMATCH", "A solar cell reference does not match its immutable GIS publication.");
        }
        const cell = getCriterionCell(candidateAlternative, sourceCriterion.id);
        const snapshot = candidatePublication.solar_analyses.find((item) => item?.snapshot_id === reference.snapshotId);
        if (!cell || !snapshot || cell.value !== cell.evaluation_value
          || cell.value !== snapshot.result?.statistics?.weighted_mean) {
          throwIntegrationError(422, "GIS_SOLAR_SOURCE_MISMATCH", "The solar cell value does not match its frozen result snapshot.");
        }
        signatures.add(exact.compatibilitySha256);
        const provenance = cell.provenance ?? {};
        const snapshotIdentity = snapshot.geometry_identity ?? {};
        return {
          draftId: alternative.draftId || null,
          value: cell.evaluation_value,
          referenceValue: cell.reference_value ?? cell.value,
          evaluationValue: cell.evaluation_eligible === true ? cell.evaluation_value : null,
          evaluationEligible: cell.evaluation_eligible === true,
          evaluationReason: cell.evaluation_reason ?? null,
          eligibilityPolicyId: sourceCriterion.eligibility_policy_id ?? null,
          eligibilityPolicyVersion: candidatePublication.preparation_identity?.objective_policy_version ?? null,
          dataStatus: cell.data_status ?? null,
          comparability: cell.comparability ?? null,
          status: "available",
          unit: cell.unit,
          geometryId,
          publicationId: candidatePublication.id,
          publicationSchemaVersion: candidatePublication.publication_schema_version,
          publicationSourceKind: candidatePublication.source?.kind ?? null,
          preparationFingerprint: candidatePublication.preparation_identity?.fingerprint ?? null,
          geometryRevision: candidateAlternative.geometry_revision,
          geometryFingerprint: candidateAlternative.geometry_fingerprint,
          provenance: {
            kind: "solar_analysis_snapshot",
            publicationId: candidatePublication.id,
            snapshotId: snapshot.snapshot_id,
            criterionId: sourceCriterion.id,
            productId: snapshot.product_id,
            projectId: exact.projectId,
            provider: provenance.provider,
            providerProduct: provenance.provider_product,
            providerVersion: provenance.provider_version,
            datasetRelease: provenance.dataset_release,
            source: snapshot.source,
            plane: snapshot.plane,
            period: snapshot.period,
            unit: snapshot.unit,
            variable: provenance.variable,
            rasterResolutionDegrees: snapshot.grid_resolution_degrees,
            rasterCrs: provenance.raster_crs,
            coverage: cell.quality?.coverage ?? null,
            validCellCount: cell.quality?.counts?.valid_cell_count ?? null,
            representativeness: cell.quality?.representativeness ?? null,
            warnings: cell.quality?.warnings ?? [],
            geometryRevision: snapshot.geometry_revision,
            geometryFingerprintFormat: reference.geometryFingerprintFormat,
            geometryFingerprint: reference.geometryFingerprint,
            solarGeometryFingerprintFormat: reference.solarGeometryFingerprintFormat,
            solarGeometryFingerprint: reference.solarGeometryFingerprint,
            executionFingerprint: snapshot.execution_fingerprint,
            contentFingerprint: snapshot.content_fingerprint,
            compatibilitySha256: exact.compatibilitySha256,
            preparationFingerprint: candidatePublication.preparation_identity.fingerprint,
            algorithmVersion: snapshot.algorithm_version,
            persistenceSchemaVersion: snapshot.persistence_schema_version,
            resultSchemaVersion: snapshot.result_schema_version,
            calculatedAt: snapshot.calculated_at,
            savedAt: snapshot.saved_at,
            provenanceUrl: provenance.provenance_url,
            license: provenance.license,
            attribution: provenance.attribution,
            geometryIdentity: snapshotIdentity,
          },
        };
      });
      if (signatures.size > 1) {
        throwIntegrationError(409, "GIS_SOLAR_COMPATIBILITY_CONFLICT", "Solar cells combine incompatible raster or algorithm identities.");
      }
      return {
        draftId: criterion.id,
        publicationId: publication.id,
        criterionId: sourceCriterion.id,
        publicationIds: scope,
        sourceName: String(sourceCriterion.name || criterion.name),
        sourceDescription: String(sourceCriterion.description || ""),
        unit: String(sourceCriterion.unit || ""),
        definitionVersion: sourceCriterion.definition_version ?? null,
        catalogVersion: publication.solar_catalog_version ?? publication.comparison.catalog_version ?? null,
        method: sourceCriterion.method ?? null,
        definitionAvailable: sourceCriterion.definition_available !== false,
        values,
      };
    }
    const scope = criterion.gisSource.publicationIds ?? [publication.id];
    const compatible = new Set(scope.map((id) => {
      const candidate = publications.get(id)?.criteria.find((item) => item?.id === sourceCriterion.id);
      if (!candidate || candidate.unit !== sourceCriterion.unit || candidate.definition_version !== sourceCriterion.definition_version
        || candidate.method !== sourceCriterion.method
        || candidate.eligibility_policy?.policy_id !== sourceCriterion.eligibility_policy?.policy_id
        || candidate.eligibility_policy?.policy_version !== sourceCriterion.eligibility_policy?.policy_version) {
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
        const hasPolicyContract = candidatePublication.publication_schema_version === OBJECTIVE_PUBLICATION_SCHEMA;
        const available = candidateCell?.status === "available"
          && (hasPolicyContract
            ? candidateCell.evaluation_eligible === true && isFiniteNumber(candidateCell.evaluation_value)
              && candidateCell.evaluation_value === candidateCell.reference_value
            : isFiniteNumber(candidateCell?.value));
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
      const hasPolicyContract = alternativePublication?.publication_schema_version === OBJECTIVE_PUBLICATION_SCHEMA;
      const referenceValue = cell?.reference_value ?? cell?.value;
      const isAvailable = cell?.status === "available" && (hasPolicyContract
        ? cell.evaluation_eligible === true && isFiniteNumber(cell.evaluation_value)
          && cell.evaluation_value === referenceValue
        : isFiniteNumber(cell?.value));
      const retainNumericReference = ["available", "partial_data"].includes(cell?.status)
        && isFiniteNumber(referenceValue);
      return {
        draftId: alternative.draftId || null,
        value: retainNumericReference ? referenceValue : null,
        referenceValue: retainNumericReference ? referenceValue : null,
        ...(hasPolicyContract ? {
          evaluationValue: cell?.evaluation_eligible === true ? cell.evaluation_value : null,
          evaluationEligible: cell?.evaluation_eligible === true,
          evaluationReason: cell?.evaluation_reason ?? null,
          eligibilityPolicyId: cell?.eligibility_policy_id ?? null,
          eligibilityPolicyVersion: cell?.eligibility_policy_version ?? null,
          dataStatus: cell?.data_status ?? null,
          representativeness: cell?.representativeness ?? null,
          comparability: cell?.comparability ?? null,
        } : {}),
        status: isAvailable ? "available" : (cell?.status || "missing_source"),
        unit: String(cell?.unit || sourceCriterion.unit || ""),
        geometryId: sourceAlternative?.geometry_id || null,
        publicationId: sourceAlternative ? alternativePublication.id : null,
        publicationSchemaVersion: alternativePublication?.publication_schema_version ?? null,
        publicationSourceKind: alternativePublication?.source?.kind ?? null,
        preparationFingerprint: alternativePublication?.preparation_identity?.fingerprint ?? null,
        geometryRevision: sourceAlternative?.geometry_revision ?? null,
        geometryFingerprint: sourceAlternative?.geometry_fingerprint ?? null,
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
          referenceValue: retainNumericReference ? referenceValue : null,
          ...(hasPolicyContract ? {
            evaluationValue: cell?.evaluation_eligible === true ? cell.evaluation_value : null,
            evaluationEligible: cell?.evaluation_eligible === true,
            evaluationReason: cell?.evaluation_reason ?? null,
            eligibilityPolicyId: cell?.eligibility_policy_id ?? null,
            eligibilityPolicyVersion: cell?.eligibility_policy_version ?? null,
            dataStatus: cell?.data_status ?? null,
            representativeness: cell?.representativeness ?? null,
            comparability: cell?.comparability ?? null,
          } : {}),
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
      definitionVersion: sourceCriterion.definition_version ?? null,
      catalogVersion: publication.comparison.catalog_version ?? null,
      method: sourceCriterion.method ?? null,
      definitionAvailable: sourceCriterion.definition_available !== false,
      values,
    };
  });

  return { provider: "cretevalley-gis", publicationIds, alternatives, criteria };
};
