import { AppError } from "../../utils/common/errors.js";

export const SOLAR_CRITERIA = Object.freeze({
  "solar-irradiation-mean-pvgis6-era5-horizontal-2014-2024": {
    productId: "pvgis6.annual_irradiation.era5.horizontal.2014-2024", source: "ERA5", plane: "horizontal",
  },
  "solar-irradiation-mean-pvgis6-era5-optimal-2014-2024": {
    productId: "pvgis6.annual_irradiation.era5.optimal_surface_tilt.2014-2024", source: "ERA5", plane: "optimal_surface_tilt",
  },
  "solar-irradiation-mean-pvgis6-sarah3-horizontal-2014-2024": {
    productId: "pvgis6.annual_irradiation.sarah3.horizontal.2014-2024", source: "SARAH3", plane: "horizontal",
  },
  "solar-irradiation-mean-pvgis6-sarah3-optimal-2014-2024": {
    productId: "pvgis6.annual_irradiation.sarah3.optimal_surface_tilt.2014-2024", source: "SARAH3", plane: "optimal_surface_tilt",
  },
});

const SHA_RE = /^[a-f0-9]{64}$/;
const GIS_PUBLICATION_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SOLAR_GEOMETRY_FORMAT = "sha256-solar-canonical-geojson-binary64-v1";
const EWKB_GEOMETRY_FORMAT = "sha256-postgis-ewkb-v1";
const CONTENT_FINGERPRINT_FORMAT = "solar-persistence-content-v1";
const LEGACY_PREPARATION_FORMAT = "issue-preparation-sha256-v1";
const PREPARATION_FORMAT = "issue-preparation-sha256-v2";
const OBJECTIVE_POLICY_VERSION = "objective-evaluation-policy-1.0.0";
const ALGORITHM_VERSIONS = new Set(["1.0.1", "1.0.2", "1.0.3"]);
const RESULT_SCHEMA_VERSIONS = new Set(["1.0"]);
const PERSISTENCE_SCHEMA_VERSIONS = new Set(["1.0"]);
const SOLAR_METHOD = "solar-zonal-area-weighted-native-cell-intersection-mean/1.0.0";

const contractError = (reason) => new AppError("A frozen GIS solar publication failed contract validation.", {
  statusCode: 422, code: "GIS_SOLAR_PUBLICATION_INVALID", details: { reason },
});
const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const finiteNonnegative = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;

function structurallyEqual(left, right) {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length
      && left.every((item, index) => structurallyEqual(item, right[index]));
  }
  if (!isRecord(left) || !isRecord(right)) return false;
  const leftKeys = Object.keys(left).sort();
  const rightKeys = Object.keys(right).sort();
  return leftKeys.length === rightKeys.length && leftKeys.every((key, index) => key === rightKeys[index]
    && structurallyEqual(left[key], right[key]));
}

function criteriaDefinitionsMatch(publication, solarIds, selectedCriteria) {
  const comparison = publication.comparison;
  const criteria = publication.criteria;
  if (!Array.isArray(criteria) || !Array.isArray(comparison?.criteria)
    || !Array.isArray(comparison?.selection?.criteria)
    || !structurallyEqual(comparison.selection.criteria, selectedCriteria)) return false;
  const ids = criteria.map((criterion) => criterion?.id);
  const comparisonIds = comparison.criteria.map((criterion) => criterion?.id);
  if (new Set(ids).size !== ids.length || new Set(comparisonIds).size !== comparisonIds.length
    || !structurallyEqual(ids, selectedCriteria) || !structurallyEqual(comparisonIds, selectedCriteria)) return false;
  for (const id of solarIds) {
    const definition = criteria.find((item) => item?.id === id);
    const catalog = SOLAR_CRITERIA[id];
    if (!definition || !catalog || definition.product_id !== catalog.productId
      || definition.definition_version !== "1.0.0" || definition.eligibility_policy_id !== "solar-objective-eligibility-1.0"
      || definition.unit !== "kWh/m²/year" || definition.period !== "2014-2024"
      || definition.extraction_method !== "result.statistics.weighted_mean" || definition.method !== SOLAR_METHOD
      || definition.recommended_optimization !== "maximize" || definition.category !== "solar") return false;
    const comparisonDefinition = comparison.criteria.find((item) => item?.id === id);
    if (!comparisonDefinition || comparisonDefinition.product_id !== catalog.productId
      || comparisonDefinition.definition_version !== "1.0.0"
      || comparisonDefinition.eligibility_policy_id !== "solar-objective-eligibility-1.0"
      || comparisonDefinition.unit !== "kWh/m²/year" || comparisonDefinition.method !== SOLAR_METHOD) return false;
  }
  return true;
}

function validCoverage(value) {
  if (!isRecord(value)) return false;
  const areas = ["total_geometry_area_m2", "within_raster_area_m2", "valid_surface_area_m2", "nodata_area_m2", "outside_raster_area_m2"];
  const percentages = ["raster_extent_percent", "valid_surface_percent", "valid_within_extent_percent"];
  if (!areas.every((key) => finiteNonnegative(value[key])) || value.total_geometry_area_m2 <= 0
    || !percentages.every((key) => finiteNonnegative(value[key]) && value[key] <= 100)) return false;

  const total = value.total_geometry_area_m2;
  const within = value.within_raster_area_m2;
  const valid = value.valid_surface_area_m2;
  const nodata = value.nodata_area_m2;
  const outside = value.outside_raster_area_m2;
  const ulp = total < 2 ** -1022 ? Number.MIN_VALUE : 2 ** (Math.floor(Math.log2(total)) - 52);
  const tolerance = Math.max(Math.min(1e-6, total * 5e-9), ulp * 64);
  if (Math.abs(within + outside - total) > tolerance
    || Math.abs(valid + nodata - within) > tolerance
    || Math.abs(valid + nodata + outside - total) > tolerance) return false;

  const percentage = (numerator, denominator) => {
    if (denominator <= 0 || numerator < -tolerance || numerator > denominator + tolerance) return null;
    if (Math.abs(numerator) <= tolerance) return 0;
    if (Math.abs(denominator - numerator) <= tolerance) return 100;
    return 100 * numerator / denominator;
  };
  const matches = (actual, expected) => expected !== null
    && Math.abs(actual - expected) <= Math.max(1e-9, Math.abs(expected) * 1e-12);
  const expectedRaster = percentage(within, total);
  const expectedValid = percentage(valid, total);
  const expectedWithin = percentage(valid, within);
  if (!matches(value.raster_extent_percent, expectedRaster)
    || !matches(value.valid_surface_percent, expectedValid)
    || !matches(value.valid_within_extent_percent, expectedWithin)) return false;

  // An evaluable 1.2 solar cell must have complete area coverage. Partial
  // surfaces remain informative in GIS but cannot enter an objective Issue.
  return Math.abs(total - within) <= tolerance && Math.abs(total - valid) <= tolerance
    && nodata <= tolerance && outside <= tolerance;
}

function compatibilityMethodIdentity(method) {
  if (!isRecord(method)) return null;
  const identity = structuredClone(method);
  // The result carries a readable formula; GIS hashes the numeric tolerance fields.
  if (isRecord(identity.area_reconciliation_tolerance)) {
    delete identity.area_reconciliation_tolerance.formula;
  }
  return identity;
}

function snapshotProvenanceMatches(snapshot, cell, compatibility) {
  const result = snapshot?.result;
  const product = result?.product;
  const sourceFile = result?.source_file_identity;
  const raster = result?.source_raster_metadata;
  const provenance = cell?.provenance;
  const compatibilityIdentity = provenance?.compatibility_identity;
  const expectedCompatibilityIdentity = {
    criterion_id: cell?.criterion_id,
    definition_version: cell?.definition_version,
    eligibility_policy_id: cell?.eligibility_policy_id,
    criterion_method: provenance?.criterion_method,
    extraction_method: provenance?.extraction_method,
    product_id: product?.id,
    provider: product?.provider,
    provider_product: provenance?.provider_product,
    provider_version: product?.provider_version,
    dataset_release: product?.dataset_release,
    source: product?.source,
    variable: product?.variable,
    plane: product?.plane,
    period: product?.period,
    unit: product?.unit,
    catalog_unit: product?.catalog_unit,
    nodata_value: product?.nodata_value,
    license: product?.license,
    attribution: product?.attribution,
    provenance_url: product?.provenance_url,
    raster_crs: product?.crs,
    resolution_degrees: product?.resolution_degrees,
    pixel_interpretation: product?.pixel_interpretation,
    source_raster_metadata: {
      observed_unit_tag: raster?.observed_unit_tag,
      expected_unit_tag: product?.catalog_expected_geotiff_unit_tag,
      pixel_interpretation: raster?.pixel_interpretation,
      data_type: raster?.data_type,
    },
    source_filename: sourceFile?.filename,
    source_size_bytes: sourceFile?.size_bytes,
    source_raster_sha256: sourceFile?.sha256,
    catalog_manifest_sha256: sourceFile?.catalog_manifest_sha256,
    result_schema_version: result?.schema_version,
    algorithm_version: result?.algorithm_version,
    method: compatibilityMethodIdentity(provenance?.method ?? result?.method),
  };
  const counts = result?.quality;
  const coverage = result?.coverage;
  const representativeness = result?.representativeness;
  return result?.status === "available" && isRecord(product) && product.id === snapshot.product_id
    && product.source === snapshot.source && product.plane === snapshot.plane
    && product.period === snapshot.period && product.unit === snapshot.unit
    && product.crs === provenance?.raster_crs
    && typeof product.provider === "string" && product.provider.length > 0
    && typeof product.provider_version === "string" && product.provider_version.length > 0
    && typeof product.dataset_release === "string" && product.dataset_release.length > 0
    && product.provider_version === provenance.provider_version && product.dataset_release === provenance.dataset_release
    && product.variable === provenance.variable && product.pixel_interpretation === provenance.pixel_interpretation
    && product.resolution_degrees === snapshot.grid_resolution_degrees
    && typeof provenance.provider_product === "string" && provenance.provider_product.length > 0
    && typeof provenance.provenance_url === "string" && provenance.provenance_url.length > 0
    && typeof provenance.license === "string" && provenance.license.length > 0
    && typeof provenance.attribution === "string" && provenance.attribution.length > 0
    && isRecord(sourceFile) && typeof sourceFile.filename === "string" && sourceFile.filename.length > 0
    && Number.isSafeInteger(sourceFile.size_bytes) && sourceFile.size_bytes > 0
    && SHA_RE.test(String(sourceFile.sha256 || ""))
    && SHA_RE.test(String(sourceFile.catalog_manifest_sha256 || ""))
    && sourceFile.verification === "verified solar catalog bundle"
    && isRecord(raster) && typeof raster.data_type === "string" && raster.data_type.length > 0
    && RESULT_SCHEMA_VERSIONS.has(result.schema_version) && snapshot.result_schema_version === result.schema_version
    && result.algorithm_version === snapshot.algorithm_version && ALGORITHM_VERSIONS.has(result.algorithm_version)
    && isRecord(counts) && Number.isInteger(counts.valid_cell_count) && counts.valid_cell_count > 0
    && Number.isInteger(counts.intersected_unique_cell_count) && counts.intersected_unique_cell_count >= counts.valid_cell_count
    && Number.isInteger(counts.candidate_cell_count) && counts.candidate_cell_count >= counts.intersected_unique_cell_count
    && Number.isInteger(counts.nodata_cell_count) && counts.nodata_cell_count + counts.valid_cell_count === counts.intersected_unique_cell_count
    && isRecord(representativeness)
    && representativeness.state === (counts.valid_cell_count === 1 ? "single_cell" : "multiple_cells")
    && representativeness.native_grid_resolution_degrees === product.resolution_degrees
    && Array.isArray(representativeness.warnings)
    && validCoverage(coverage) && structurallyEqual(cell.quality?.coverage, coverage)
    && structurallyEqual(cell.quality?.counts, counts)
    && structurallyEqual(cell.quality?.representativeness, result.representativeness)
    && structurallyEqual(cell.quality?.warnings, result.warnings)
    && structurallyEqual(compatibilityIdentity, expectedCompatibilityIdentity)
    && provenance.compatibility_sha256 === compatibility?.compatibility_sha256
    && provenance.source_filename === sourceFile.filename
    && provenance.source_raster_sha256 === sourceFile.sha256
    && provenance.catalog_manifest_sha256 === sourceFile.catalog_manifest_sha256;
}

function verifyCell(publication, alternative, cell, snapshotById, prepIdentity, expectedProjectId) {
  const id = cell?.criterion_id;
  const product = SOLAR_CRITERIA[id];
  const provenance = cell?.provenance;
  const compatibility = publication.solar_compatibility?.[id];
  if (!product || !isRecord(provenance) || provenance.source_kind !== "solar_analysis_snapshot"
    || cell.definition_version !== "1.0.0" || cell.eligibility_policy_id !== "solar-objective-eligibility-1.0"
    || cell.product_id !== product.productId || cell.unit !== "kWh/m²/year"
    || cell.status !== "available" || cell.data_status !== "available" || cell.evaluation_eligible !== true
    || !finiteNonnegative(cell.value) || cell.value !== cell.evaluation_value
    || cell.individual_eligibility?.state !== "eligible" || cell.compatibility?.state !== "compatible"
    || !SHA_RE.test(String(cell.compatibility?.sha256 || ""))
    || cell.compatibility.sha256 !== compatibility?.compatibility_sha256
    || compatibility?.state !== "compatible" || compatibility?.evaluation_eligible !== true) {
    throw contractError("solar_cell_not_evaluable");
  }
  const snapshotId = provenance.solar_snapshot_id;
  const snapshot = snapshotById.get(snapshotId);
  const reviewedCell = prepIdentity.solar_reviewed_cells?.find((item) => item?.geometry_id === alternative.geometry_id
    && item?.criterion_id === id);
  if (!snapshot || snapshot.criterion_id !== id || snapshot.geometry_id !== alternative.geometry_id
    || snapshot.project_id !== expectedProjectId || snapshot.geometry_revision !== alternative.geometry_revision
    || snapshot.product_id !== product.productId || snapshot.unit !== "kWh/m²/year"
    || snapshot.source !== product.source || snapshot.plane !== product.plane || snapshot.period !== "2014-2024"
    || snapshot.geometry_crs !== "EPSG:4326" || snapshot.data_status !== "available"
    || !ALGORITHM_VERSIONS.has(snapshot.algorithm_version)
    || !RESULT_SCHEMA_VERSIONS.has(snapshot.result_schema_version)
    || !PERSISTENCE_SCHEMA_VERSIONS.has(snapshot.persistence_schema_version)
    || !isRecord(snapshot.result) || !isRecord(snapshot.result.statistics)
    || !finiteNonnegative(snapshot.result.statistics.weighted_mean)
    || snapshot.result.statistics.weighted_mean !== cell.value
    || snapshot.execution_fingerprint_format !== "solar-execution-v1"
    || !SHA_RE.test(String(snapshot.execution_fingerprint || ""))
    || snapshot.content_fingerprint_format !== CONTENT_FINGERPRINT_FORMAT
    || !SHA_RE.test(String(snapshot.content_fingerprint || ""))
    || !snapshotProvenanceMatches(snapshot, cell, compatibility)) {
    throw contractError("solar_snapshot_cell_mismatch");
  }
  if (!reviewedCell || reviewedCell.snapshot_id !== snapshotId
    || reviewedCell.project_id !== expectedProjectId
    || reviewedCell.execution_fingerprint !== snapshot.execution_fingerprint
    || reviewedCell.content_fingerprint !== snapshot.content_fingerprint
    || reviewedCell.evaluation_value !== cell.evaluation_value || reviewedCell.evaluation_eligible !== true
    || reviewedCell.status !== "available" || reviewedCell.data_status !== "available") {
    throw contractError("solar_preparation_cell_mismatch");
  }
  const geometryIdentity = snapshot.geometry_identity;
  const geometryReference = snapshot.geometry_snapshot_reference;
  const solarGeometryFingerprint = prepIdentity.selection.alternatives
    .find((item) => item.geometry_id === alternative.geometry_id)?.solar_geometry_fingerprint;
  if (!isRecord(geometryIdentity) || geometryIdentity.postgis_ewkb_fingerprint_format !== EWKB_GEOMETRY_FORMAT
    || !SHA_RE.test(String(geometryIdentity.postgis_ewkb_fingerprint || ""))
    || geometryIdentity.postgis_ewkb_fingerprint !== alternative.geometry_fingerprint
    || geometryIdentity.solar_geojson_fingerprint_format !== SOLAR_GEOMETRY_FORMAT
    || !SHA_RE.test(String(geometryIdentity.solar_geojson_fingerprint || ""))
    || geometryIdentity.solar_geojson_fingerprint !== solarGeometryFingerprint
    || !isRecord(geometryReference)
    || geometryReference.comparison_alternative_geometry_id !== alternative.geometry_id
    || geometryReference.comparison_alternative_project_id !== expectedProjectId
    || geometryReference.comparison_alternative_geometry_revision !== alternative.geometry_revision
    || geometryReference.comparison_alternative_geometry_fingerprint !== alternative.geometry_fingerprint
    || geometryReference.comparison_alternative_solar_geometry_fingerprint !== solarGeometryFingerprint
    || provenance.solar_execution_fingerprint !== snapshot.execution_fingerprint
    || provenance.solar_content_fingerprint !== snapshot.content_fingerprint
    || provenance.solar_geometry_fingerprint !== solarGeometryFingerprint
    || provenance.product_id !== product.productId || provenance.geometry_revision !== alternative.geometry_revision
    || provenance.project_id !== expectedProjectId || provenance.geometry_id !== alternative.geometry_id) {
    throw contractError("solar_geometry_or_provenance_mismatch");
  }
  return {
    criterionId: id,
    geometryId: alternative.geometry_id,
    publicationId: publication.id,
    preparationFingerprint: prepIdentity.fingerprint,
    snapshotId,
    projectId: expectedProjectId,
    geometryRevision: alternative.geometry_revision,
    geometryFingerprintFormat: EWKB_GEOMETRY_FORMAT,
    geometryFingerprint: alternative.geometry_fingerprint,
    solarGeometryFingerprintFormat: SOLAR_GEOMETRY_FORMAT,
    solarGeometryFingerprint,
    executionFingerprint: snapshot.execution_fingerprint,
    contentFingerprint: snapshot.content_fingerprint,
    compatibilitySha256: compatibility.compatibility_sha256,
    productId: product.productId,
  };
}

export function validateSolarPublicationDocument(publication, ownerUserId) {
  const isCurrentPublication = publication?.publication_schema_version === "objective-comparison-publication-1.3";
  const expectedPreparationFormat = isCurrentPublication ? PREPARATION_FORMAT : LEGACY_PREPARATION_FORMAT;
  const identity = publication?.preparation_identity;
  const projectId = publication?.source?.project_id;
  const selectedCriteria = Array.isArray(identity?.selection?.criteria)
    ? identity.selection.criteria.map((item) => item?.id) : [];
  const solarIds = (selectedCriteria ?? []).filter((id) => Object.hasOwn(SOLAR_CRITERIA, id));
  if (!solarIds.length || !GIS_PUBLICATION_UUID_RE.test(String(publication?.id || ""))
    || !["objective-comparison-publication-1.2", "objective-comparison-publication-1.3"].includes(publication.publication_schema_version)
    || publication.source?.kind !== "issue_preparation"
    || !GIS_PUBLICATION_UUID_RE.test(String(projectId || ""))
    || !GIS_PUBLICATION_UUID_RE.test(String(publication.source?.comparison_id || ""))
    || !Number.isSafeInteger(publication.source?.comparison_version) || publication.source.comparison_version < 1
    || publication.source?.comparison_schema_version !== publication.comparison?.schema_version
    || !SHA_RE.test(String(publication.content_fingerprint || ""))
    || publication.source?.comparison_fingerprint !== publication.comparison?.content_fingerprint
    || !SHA_RE.test(String(publication.source?.comparison_fingerprint || ""))
    || !isRecord(identity) || identity.format_version !== expectedPreparationFormat
    || identity.algorithm !== "sha256-canonical-json-v1"
    || !SHA_RE.test(String(identity.fingerprint || ""))
    || String(identity.actor_user_id).toLowerCase() !== String(ownerUserId).toLowerCase()
    || identity.solar_policy_id !== "solar-objective-eligibility-1.0"
    || identity.catalog_versions?.solar !== "solar-objective-criteria-1.0.0"
    || (isCurrentPublication && (identity.objective_policy_version !== OBJECTIVE_POLICY_VERSION
      || identity.catalog_versions?.objective !== "objective-criteria-1.1.0"))
    || publication.comparison?.solar_catalog_version !== "solar-objective-criteria-1.0.0"
    || !Array.isArray(identity.selection?.alternatives) || !Array.isArray(identity.selection?.criteria)
    || new Set(selectedCriteria).size !== selectedCriteria.length
    || !criteriaDefinitionsMatch(publication, solarIds, selectedCriteria)) {
    throw contractError("solar_publication_document_invalid");
  }
  const compatibility = publication.solar_compatibility;
  if (!isRecord(compatibility) || !structurallyEqual(Object.keys(compatibility).sort(), [...solarIds].sort())
    || solarIds.some((id) => compatibility[id]?.state !== "compatible" || compatibility[id]?.evaluation_eligible !== true
      || !SHA_RE.test(String(compatibility[id]?.compatibility_sha256 || "")))) {
    throw contractError("global_compatibility_invalid");
  }
  const selectedLocally = identity.selection.alternatives.filter((item) => item.project_id === projectId);
  const alternatives = publication.comparison.alternatives;
  const allAlternativeKeys = identity.selection.alternatives.map((item) => `${item?.project_id}:${item?.geometry_id}`);
  if (new Set(allAlternativeKeys).size !== allAlternativeKeys.length
    || identity.selection.alternatives.some((item) => !GIS_PUBLICATION_UUID_RE.test(String(item?.project_id || ""))
      || !GIS_PUBLICATION_UUID_RE.test(String(item?.geometry_id || ""))
      || typeof item.selection_version !== "string" || !/^[A-Za-z0-9_-]{64}$/.test(item.selection_version)
      || !Number.isInteger(item?.geometry_revision) || item.geometry_revision < 1
      || item.geometry_fingerprint_format !== EWKB_GEOMETRY_FORMAT || !SHA_RE.test(String(item.geometry_fingerprint || ""))
      || item.solar_geometry_fingerprint_format !== SOLAR_GEOMETRY_FORMAT
      || !SHA_RE.test(String(item.solar_geometry_fingerprint || "")))
    || selectedLocally.length === 0) {
    throw contractError("preparation_alternative_identity_invalid");
  }
  if (!Array.isArray(alternatives) || alternatives.length !== selectedLocally.length
    || !Array.isArray(publication.solar_analyses)
    || new Set(publication.solar_analyses.map((item) => item?.snapshot_id)).size !== publication.solar_analyses.length) {
    throw contractError("publication_project_content_invalid");
  }
  const snapshots = new Map(publication.solar_analyses.map((item) => [item?.snapshot_id, item]));
  if (!Array.isArray(identity.solar_reviewed_cells)
    || identity.solar_reviewed_cells.length !== identity.selection.alternatives.length * solarIds.length
    || publication.completeness?.solar_cell_count !== selectedLocally.length * solarIds.length
    || publication.completeness?.solar_snapshot_count !== selectedLocally.length * solarIds.length
    || publication.completeness?.solar_evaluation_eligible_count !== selectedLocally.length * solarIds.length) {
    throw contractError("solar_completeness_invalid");
  }
  const cellSources = [];
  const found = new Set();
  for (const alternative of alternatives) {
    const key = `${projectId}:${alternative?.geometry_id}`;
    const selected = selectedLocally.find((item) => item.geometry_id === alternative?.geometry_id);
    if (!selected || found.has(key) || selected.geometry_revision !== alternative.geometry_revision
      || selected.geometry_fingerprint !== alternative.geometry_fingerprint
      || selected.geometry_fingerprint_format !== EWKB_GEOMETRY_FORMAT
      || selected.solar_geometry_fingerprint_format !== SOLAR_GEOMETRY_FORMAT
      || !SHA_RE.test(String(selected.solar_geometry_fingerprint || ""))
      || !isRecord(alternative.geometry_snapshot) || alternative.geometry_snapshot.type !== alternative.geometry_type
      || !Array.isArray(alternative.cells)
      || new Set(alternative.cells.map((cell) => cell?.criterion_id)).size !== alternative.cells.length
      || !structurallyEqual(alternative.cells.map((cell) => cell?.criterion_id), selectedCriteria)) throw contractError("alternative_snapshot_invalid");
    found.add(key);
    for (const id of solarIds) {
      const cells = alternative.cells.filter((cell) => cell?.criterion_id === id);
      if (cells.length !== 1) throw contractError("solar_cell_missing_or_duplicated");
      cellSources.push(verifyCell(publication, alternative, cells[0], snapshots, identity, projectId));
    }
  }
  if (found.size !== selectedLocally.length || snapshots.size !== cellSources.length
    || cellSources.some((cell) => !snapshots.has(cell.snapshotId))) {
    throw contractError("solar_snapshot_set_invalid");
  }
  return { preparationIdentity: identity, solarCompatibility: compatibility, cellSources, solarIds };
}

/**
 * Validates structural correspondence issued by the authenticated GIS service.
 * Fingerprints are checked for identity and format, not independently rehashed:
 * Python canonical binary64 serialization is the GIS authority.
 */
export function validateSolarPublicationSet({ publications, selection, ownerUserId, preparationFingerprint }) {
  const solarIds = (selection.criteria ?? []).filter((id) => Object.hasOwn(SOLAR_CRITERIA, id));
  if (!solarIds.length) return { solarIds: [], summaries: [] };
  const expectedAlternatives = selection.alternatives ?? [];
  const expectedProjects = [...new Set(expectedAlternatives.map((item) => item.projectId))];
  if (!Array.isArray(publications) || publications.length !== expectedProjects.length
    || new Set(publications.map((item) => item?.id)).size !== publications.length
    || new Set(publications.map((item) => item?.source?.project_id)).size !== publications.length) {
    throw contractError("project_set_mismatch");
  }
  const expected = new Map(expectedAlternatives.map((item) => [`${item.projectId}:${item.geometryId}`, item]));
  const found = new Set();
  let sharedPreparation = null;
  const summaries = [];
  for (const publication of publications) {
    const isCurrentPublication = publication?.publication_schema_version === "objective-comparison-publication-1.3";
    const expectedPreparationFormat = isCurrentPublication ? PREPARATION_FORMAT : LEGACY_PREPARATION_FORMAT;
    if (!GIS_PUBLICATION_UUID_RE.test(String(publication?.id || ""))
      || !["objective-comparison-publication-1.2", "objective-comparison-publication-1.3"].includes(publication.publication_schema_version)
      || publication.source?.kind !== "issue_preparation"
      || publication.source?.comparison_id !== selection.draftId
      || publication.source?.comparison_version !== selection.draftVersion
      || !expectedProjects.includes(publication.source?.project_id)
      || !SHA_RE.test(String(publication.content_fingerprint || ""))
      || publication.source?.comparison_fingerprint !== publication.comparison?.content_fingerprint
      || !SHA_RE.test(String(publication.source?.comparison_fingerprint || ""))) {
      throw contractError("publication_identity_invalid");
    }
    validateSolarPublicationDocument(publication, ownerUserId);
    const identity = publication.preparation_identity;
    if (!isRecord(identity) || identity.format_version !== expectedPreparationFormat
      || identity.algorithm !== "sha256-canonical-json-v1"
      || identity.fingerprint !== preparationFingerprint || !SHA_RE.test(String(identity.fingerprint || ""))
      || String(identity.actor_user_id).toLowerCase() !== String(ownerUserId).toLowerCase()
      || identity.solar_policy_id !== "solar-objective-eligibility-1.0"
      || (isCurrentPublication && (identity.objective_policy_version !== OBJECTIVE_POLICY_VERSION
        || identity.catalog_versions?.objective !== "objective-criteria-1.1.0"))
      || !Array.isArray(identity.selection?.alternatives)
      || !Array.isArray(identity.selection?.criteria)
      || !structurallyEqual(identity.selection.alternatives.map((item) => `${item.project_id}:${item.geometry_id}`), [...expected.keys()])
      || !structurallyEqual(identity.selection.criteria.map((item) => item.id), selection.criteria)) {
      throw contractError("preparation_identity_invalid");
    }
    if (sharedPreparation && !structurallyEqual(sharedPreparation, identity)) throw contractError("preparation_set_disagreement");
    sharedPreparation = identity;
    if (!criteriaDefinitionsMatch(publication, solarIds, selection.criteria)) throw contractError("criterion_definition_mismatch");
    const compatibility = publication.solar_compatibility;
    if (!isRecord(compatibility) || !structurallyEqual(Object.keys(compatibility).sort(), [...solarIds].sort())
      || solarIds.some((id) => compatibility[id]?.state !== "compatible" || compatibility[id]?.evaluation_eligible !== true
        || !SHA_RE.test(String(compatibility[id]?.compatibility_sha256 || "")))) {
      throw contractError("global_compatibility_invalid");
    }
    const alternatives = publication.comparison.alternatives;
    const expectedLocal = expectedAlternatives.filter((item) => item.projectId === publication.source.project_id);
    if (!Array.isArray(alternatives) || alternatives.length !== expectedLocal.length) throw contractError("project_alternative_set_mismatch");
    const snapshots = publication.solar_analyses;
    if (!Array.isArray(snapshots) || new Set(snapshots.map((item) => item?.snapshot_id)).size !== snapshots.length) {
      throw contractError("solar_snapshot_set_invalid");
    }
    const snapshotById = new Map(snapshots.map((item) => [item?.snapshot_id, item]));
    const cellSources = [];
    for (const alternative of alternatives) {
      const key = `${publication.source.project_id}:${alternative?.geometry_id}`;
      const reference = expected.get(key);
      if (!reference || found.has(key) || !Number.isInteger(alternative.geometry_revision) || alternative.geometry_revision < 1
        || !SHA_RE.test(String(alternative.geometry_fingerprint || ""))
        || !isRecord(alternative.geometry_snapshot) || alternative.geometry_snapshot.type !== alternative.geometry_type) {
        throw contractError("alternative_snapshot_invalid");
      }
      const prepAlternative = identity.selection.alternatives.find((item) => item.geometry_id === alternative.geometry_id);
      if (!prepAlternative || prepAlternative.project_id !== publication.source.project_id
        || prepAlternative.selection_version !== reference.version
        || prepAlternative.geometry_revision !== alternative.geometry_revision
        || prepAlternative.geometry_fingerprint !== alternative.geometry_fingerprint
        || prepAlternative.geometry_fingerprint_format !== EWKB_GEOMETRY_FORMAT
        || prepAlternative.solar_geometry_fingerprint_format !== SOLAR_GEOMETRY_FORMAT
        || !SHA_RE.test(String(prepAlternative.solar_geometry_fingerprint || ""))) {
        throw contractError("alternative_preparation_identity_mismatch");
      }
      found.add(key);
      const cells = alternative.cells;
      if (!Array.isArray(cells)) throw contractError("solar_cells_missing");
      for (const id of solarIds) {
        const matching = cells.filter((cell) => cell?.criterion_id === id);
        if (matching.length !== 1) throw contractError("solar_cell_missing_or_duplicated");
        cellSources.push(verifyCell(publication, alternative, matching[0], snapshotById, identity, publication.source.project_id));
      }
    }
    if (found.size !== expectedLocal.length + summaries.reduce((count, item) => count + item.alternatives.length, 0)) {
      throw contractError("duplicate_project_alternative");
    }
    if (snapshotById.size !== cellSources.length || cellSources.some((cell) => !snapshotById.has(cell.snapshotId))) {
      throw contractError("unreferenced_or_missing_solar_snapshot");
    }
    summaries.push({
      id: publication.id,
      projectId: publication.source.project_id,
      projectName: publication.source.project_name,
      publicationSchemaVersion: publication.publication_schema_version,
      preparationIdentity: identity,
      solarCompatibility: compatibility,
      criteria: publication.criteria,
      alternatives: alternatives.map((item) => ({
        geometryId: item.geometry_id, name: item.name, geometryType: item.geometry_type,
        geometryRevision: item.geometry_revision, geometryFingerprint: item.geometry_fingerprint,
      })),
      solarCellSources: cellSources,
    });
  }
  if (found.size !== expected.size || [...expected.keys()].some((key) => !found.has(key))) throw contractError("selection_incomplete");
  return { solarIds, preparationIdentity: sharedPreparation, summaries };
}
