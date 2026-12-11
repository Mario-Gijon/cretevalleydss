import { describe, expect, it } from "vitest";
import {
  SOLAR_CRITERIA, validateSolarPublicationDocument, validateSolarPublicationSet,
} from "../modules/gisIntegration/solarPublicationContract.js";

const criterionId = "solar-irradiation-mean-pvgis6-sarah3-horizontal-2014-2024";
const definition = {
  id: criterionId, name: "Annual irradiation", description: "Synthetic solar fixture", category: "solar",
  category_name: "Energía solar", product_id: SOLAR_CRITERIA[criterionId].productId,
  provider: "European Commission, Joint Research Centre", provider_product: "PVGIS 6 Geospatial Solar Radiation and PV Performance Data",
  provider_version: "6", dataset_release: "1.0.0", source: "SARAH3", variable: "annual_irradiation",
  plane: "horizontal", period: "2014-2024", unit: "kWh/m²/year",
  extraction_method: "result.statistics.weighted_mean", method: "solar-zonal-area-weighted-native-cell-intersection-mean/1.0.0",
  definition_version: "1.0.0", geometry_types: ["Polygon", "MultiPolygon"], recommended_optimization: "maximize",
  eligibility_policy_id: "solar-objective-eligibility-1.0",
};

const sha = (digit) => digit.repeat(64);
const projectId = "a3000000-0000-0000-0000-000000000001";
const geometryId = "a4000000-0000-0000-0000-000000000001";
const publicationId = "a5000000-0000-0000-0000-000000000001";
const snapshotId = "a6000000-0000-0000-0000-000000000001";
const draftId = "a7000000-0000-0000-0000-000000000001";
const preparationFingerprint = sha("1");
const compatibilitySha = sha("2");
const geometryFingerprint = sha("3");
const solarGeometryFingerprint = sha("4");
const executionFingerprint = sha("5");
const contentFingerprint = sha("6");
const value = 0;

function makeDocument(overrides = {}, algorithmVersion = "1.0.3") {
  const product = {
    id: definition.product_id, provider: definition.provider, provider_version: "6", dataset_release: "1.0.0",
    source: "SARAH3", variable: "annual_irradiation", plane: "horizontal", period: "2014-2024",
    unit: "kWh/m²/year", catalog_unit: "kWh/m²/year", catalog_expected_geotiff_unit_tag: "kWh/m²/year",
    nodata_value: -9999, license: "CC BY 4.0", attribution: "PVGIS attribution",
    provenance_url: "https://example.invalid/pvgis", crs: "EPSG:4326", resolution_degrees: 0.008333333333333333,
    pixel_interpretation: "Area",
  };
  const sourceFile = {
    filename: "pvgis6_sarah3_horizontal.tif", size_bytes: 4096, sha256: sha("7"),
    catalog_manifest_sha256: sha("8"), verification: "verified solar catalog bundle",
  };
  const raster = {
    observed_unit_tag: "kWh/m²/year", pixel_interpretation: "Area", data_type: "Float32",
  };
  const result = {
    schema_version: "1.0", algorithm_version: algorithmVersion, status: "available", product,
    source_file_identity: sourceFile, source_raster_metadata: raster,
    method: { weighting: "native-cell area" },
    statistics: { weighted_mean: value },
    coverage: {
      total_geometry_area_m2: 100, within_raster_area_m2: 100, valid_surface_area_m2: 100,
      nodata_area_m2: 0, outside_raster_area_m2: 0, raster_extent_percent: 100,
      valid_surface_percent: 100, valid_within_extent_percent: 100,
    },
    quality: { intersected_unique_cell_count: 1, candidate_cell_count: 1, valid_cell_count: 1, nodata_cell_count: 0 },
    representativeness: { state: "single_cell", native_grid_resolution_degrees: product.resolution_degrees, warnings: [] },
    warnings: [],
  };
  const compatibilityIdentity = {
    criterion_id: criterionId, definition_version: "1.0.0", eligibility_policy_id: "solar-objective-eligibility-1.0",
    criterion_method: definition.method, extraction_method: definition.extraction_method,
    product_id: product.id, provider: product.provider, provider_product: definition.provider_product,
    provider_version: product.provider_version, dataset_release: product.dataset_release, source: product.source,
    variable: product.variable, plane: product.plane, period: product.period, unit: product.unit,
    catalog_unit: product.catalog_unit, nodata_value: product.nodata_value, license: product.license,
    attribution: product.attribution, provenance_url: product.provenance_url, raster_crs: product.crs,
    resolution_degrees: product.resolution_degrees, pixel_interpretation: product.pixel_interpretation,
    source_raster_metadata: {
      observed_unit_tag: raster.observed_unit_tag, expected_unit_tag: product.catalog_expected_geotiff_unit_tag,
      pixel_interpretation: raster.pixel_interpretation, data_type: raster.data_type,
    },
    source_filename: sourceFile.filename, source_size_bytes: sourceFile.size_bytes,
    source_raster_sha256: sourceFile.sha256, catalog_manifest_sha256: sourceFile.catalog_manifest_sha256,
    result_schema_version: result.schema_version, algorithm_version: result.algorithm_version, method: result.method,
  };
  const provenance = {
    source_kind: "solar_analysis_snapshot", criterion_id: criterionId, product_id: product.id,
    project_id: projectId, geometry_id: geometryId, geometry_revision: 1,
    solar_snapshot_id: snapshotId, solar_geometry_fingerprint: solarGeometryFingerprint,
    solar_execution_fingerprint: executionFingerprint, solar_content_fingerprint: contentFingerprint,
    provider: product.provider, provider_product: definition.provider_product, provider_version: product.provider_version,
    dataset_release: product.dataset_release, source: product.source, variable: product.variable, plane: product.plane,
    period: product.period, unit: product.unit, pixel_interpretation: product.pixel_interpretation,
    raster_crs: product.crs, raster_resolution_degrees: product.resolution_degrees,
    source_filename: sourceFile.filename, source_raster_sha256: sourceFile.sha256,
    catalog_manifest_sha256: sourceFile.catalog_manifest_sha256, provenance_url: product.provenance_url,
    license: product.license, attribution: product.attribution, criterion_method: definition.method,
    extraction_method: definition.extraction_method, compatibility_identity: compatibilityIdentity,
    compatibility_sha256: compatibilitySha,
  };
  const alternative = {
    geometry_id: geometryId, name: "Solar fixture", geometry_type: "Polygon", geometry_revision: 1,
    geometry_fingerprint: geometryFingerprint, geometry_snapshot: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [0, 1], [0, 0]]] },
    cells: [{
      criterion_id: criterionId, definition_version: "1.0.0", eligibility_policy_id: "solar-objective-eligibility-1.0",
      product_id: product.id, unit: "kWh/m²/year", value, evaluation_value: value, reference_value: value,
      status: "available", data_status: "available", evaluation_eligible: true,
      individual_eligibility: { state: "eligible", reason: null }, compatibility: { state: "compatible", sha256: compatibilitySha },
      quality: { coverage: result.coverage, counts: result.quality, representativeness: result.representativeness, warnings: [] },
      provenance,
    }],
  };
  const selectionAlternative = {
    project_id: projectId, geometry_id: geometryId, selection_version: sha("9"), geometry_revision: 1,
    geometry_fingerprint_format: "sha256-postgis-ewkb-v1", geometry_fingerprint: geometryFingerprint,
    solar_geometry_fingerprint_format: "sha256-solar-canonical-geojson-binary64-v1",
    solar_geometry_fingerprint: solarGeometryFingerprint,
  };
  const comparison = {
    schema_version: "issue-preparation-comparison-1.0", catalog_version: "objective-criteria-1.0",
    solar_catalog_version: "solar-objective-criteria-1.0.0", content_fingerprint: sha("a"),
    selection: { criteria: [criterionId] }, criteria: [definition], alternatives: [alternative],
  };
  const identity = {
    format_version: "issue-preparation-sha256-v1", algorithm: "sha256-canonical-json-v1",
    fingerprint: preparationFingerprint, actor_user_id: "aaaaaaaaaaaaaaaaaaaaaaaa",
    solar_policy_id: "solar-objective-eligibility-1.0", catalog_versions: { solar: "solar-objective-criteria-1.0.0" },
    selection: { alternatives: [selectionAlternative], criteria: [definition] },
    solar_reviewed_cells: [{
      project_id: projectId, geometry_id: geometryId, criterion_id: criterionId, snapshot_id: snapshotId,
      evaluation_eligible: true, evaluation_value: value, status: "available", data_status: "available",
      execution_fingerprint: executionFingerprint, content_fingerprint: contentFingerprint,
    }],
  };
  const document = {
    id: publicationId, publication_schema_version: "objective-comparison-publication-1.2",
    content_fingerprint: sha("b"),
    source: {
      kind: "issue_preparation", project_id: projectId, project_name: "Project A", comparison_id: draftId,
      comparison_version: 3, comparison_schema_version: comparison.schema_version,
      comparison_fingerprint: comparison.content_fingerprint,
    },
    criteria: [definition], comparison, analyses: [],
    completeness: {
      solar_cell_count: 1, solar_snapshot_count: 1, solar_evaluation_eligible_count: 1,
    },
    solar_compatibility: { [criterionId]: { state: "compatible", evaluation_eligible: true, compatibility_sha256: compatibilitySha } },
    preparation_identity: identity,
    solar_analyses: [{
      snapshot_id: snapshotId, criterion_id: criterionId, project_id: projectId, geometry_id: geometryId,
      geometry_revision: 1, product_id: product.id, source: product.source, plane: product.plane,
      period: product.period, unit: product.unit, grid_resolution_degrees: product.resolution_degrees,
      geometry_crs: "EPSG:4326", persistence_schema_version: "1.0", result_schema_version: "1.0",
      algorithm_version: algorithmVersion, data_status: "available",
      geometry_identity: {
        postgis_ewkb_fingerprint_format: "sha256-postgis-ewkb-v1", postgis_ewkb_fingerprint: geometryFingerprint,
        solar_geojson_fingerprint_format: "sha256-solar-canonical-geojson-binary64-v1",
        solar_geojson_fingerprint: solarGeometryFingerprint,
      },
      geometry_snapshot_reference: {
        comparison_alternative_geometry_id: geometryId, comparison_alternative_project_id: projectId,
        comparison_alternative_geometry_revision: 1, comparison_alternative_geometry_fingerprint: geometryFingerprint,
        comparison_alternative_solar_geometry_fingerprint: solarGeometryFingerprint,
      },
      execution_fingerprint_format: "solar-execution-v1", execution_fingerprint: executionFingerprint,
      content_fingerprint_format: "solar-persistence-content-v1", content_fingerprint: contentFingerprint, result,
    }],
  };
  return applyOverrides(document, overrides);
}

function applyOverrides(document, overrides) {
  const result = structuredClone(document);
  for (const [path, value] of Object.entries(overrides)) {
    const segments = path.split(".");
    let target = result;
    for (const segment of segments.slice(0, -1)) target = target[segment];
    target[segments.at(-1)] = value;
  }
  return result;
}

describe("frozen solar publication contract", () => {
  const ownerUserId = "a".repeat(24);

  it.each(["1.0.1", "1.0.2", "1.0.3"])("accepts a complete historical/current algorithm version %s", (algorithmVersion) => {
    const publication = makeDocument({}, algorithmVersion);
    expect(validateSolarPublicationDocument(publication, ownerUserId).cellSources).toHaveLength(1);
  });

  it("accepts a complete 1.2 frozen zero value and exact preparation identity", () => {
    const publication = makeDocument();
    expect(validateSolarPublicationDocument(publication, ownerUserId).cellSources[0]).toMatchObject({
      criterionId, geometryId, publicationId, snapshotId, productId: definition.product_id,
      preparationFingerprint,
    });
    expect(validateSolarPublicationSet({
      publications: [publication],
      selection: { draftId, draftVersion: 3, alternatives: [{ projectId, geometryId, version: sha("9") }], criteria: [criterionId] },
      ownerUserId, preparationFingerprint,
    }).summaries).toHaveLength(1);
  });

  it.each([
    ["coherent partial coverage", {
      total_geometry_area_m2: 100, within_raster_area_m2: 80, valid_surface_area_m2: 80,
      nodata_area_m2: 0, outside_raster_area_m2: 20, raster_extent_percent: 80,
      valid_surface_percent: 80, valid_within_extent_percent: 100,
    }],
    ["inconsistent partial coverage", {
      total_geometry_area_m2: 100, within_raster_area_m2: 80, valid_surface_area_m2: 70,
      nodata_area_m2: 5, outside_raster_area_m2: 20, raster_extent_percent: 80,
      valid_surface_percent: 70, valid_within_extent_percent: 87.5,
    }],
  ])("rejects an available, evaluation-eligible cell with %s", (_label, coverage) => {
    const publication = makeDocument({
      "solar_analyses.0.result.coverage": coverage,
      "comparison.alternatives.0.cells.0.quality.coverage": coverage,
    });
    expect(() => validateSolarPublicationDocument(publication, ownerUserId)).toThrow();
  });

  it.each([
    ["boolean", true], ["numeric string", "0"], ["null", null], ["infinity", Number.POSITIVE_INFINITY],
  ])("rejects a %s as a solar evaluation value", (_label, invalidValue) => {
    const publication = makeDocument({ "comparison.alternatives.0.cells.0.value": invalidValue });
    expect(() => validateSolarPublicationDocument(publication, ownerUserId)).toThrow();
  });

  it("rejects a value that disagrees with the frozen snapshot", () => {
    const publication = makeDocument({ "comparison.alternatives.0.cells.0.value": 12 });
    expect(() => validateSolarPublicationDocument(publication, ownerUserId)).toThrow();
  });

  it("rejects absent snapshots, incompatible products, and unknown publication versions", () => {
    expect(() => validateSolarPublicationDocument(makeDocument({ solar_analyses: [] }), ownerUserId)).toThrow();
    expect(() => validateSolarPublicationDocument(makeDocument({ "solar_analyses.0.product_id": "other-product" }), ownerUserId)).toThrow();
    expect(() => validateSolarPublicationDocument(makeDocument({ publication_schema_version: "objective-comparison-publication-1.4" }), ownerUserId)).toThrow();
  });

  it("accepts the current objective publication and preparation identity while retaining the historical solar contract", () => {
    const publication = makeDocument({
      publication_schema_version: "objective-comparison-publication-1.3",
      "source.comparison_schema_version": "objective-comparison-1.2",
      "comparison.schema_version": "objective-comparison-1.2",
      "comparison.catalog_version": "objective-criteria-1.1.0",
      "preparation_identity.format_version": "issue-preparation-sha256-v2",
      "preparation_identity.objective_policy_version": "objective-evaluation-policy-1.0.0",
      "preparation_identity.catalog_versions.objective": "objective-criteria-1.1.0",
    });
    expect(validateSolarPublicationDocument(publication, ownerUserId).cellSources).toHaveLength(1);
  });

  it("rejects a publication set that omits a requested project", () => {
    expect(() => validateSolarPublicationSet({
      publications: [makeDocument()],
      selection: {
        draftId, draftVersion: 3,
        alternatives: [
          { projectId, geometryId, version: sha("9") },
          { projectId: "b3000000-0000-0000-0000-000000000001", geometryId: "b4000000-0000-0000-0000-000000000001", version: sha("b") },
        ],
        criteria: [criterionId],
      },
      ownerUserId, preparationFingerprint,
    })).toThrow();
  });
});
