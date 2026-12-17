import { afterEach, describe, expect, it, vi } from "vitest";
import {
  resolveGisIssueSourcesOrThrow, solarReferenceMatchesFrozenGeometry,
} from "../modules/gisIntegration/resolveGisIssueSources.js";
import { resolveGisObjectiveCellCompatibility } from "../modules/gisIntegration/resolveGisObjectiveCellCompatibility.js";
import { buildGisPublicationPreview } from "../modules/gisIntegration/gisPublicationClient.js";
import { normalizeCreateIssueInput } from "../modules/issues/creation/normalizeCreateIssueInput.js";
import { createCriteriaRecursively } from "../modules/issues/creation/createIssueDocuments.js";
import { Criterion } from "../models/Criteria.js";
import { Issue } from "../models/Issues.js";
import mongoose from "mongoose";

const publicationId = "c7a39d4d-0f09-4e87-aac2-a67a1fd84625";
const secondPublicationId = "d7a39d4d-0f09-4e87-aac2-a67a1fd84626";
const geometryA = "a27e810d-4fe5-4ad9-9348-9067f680f4f3";
const geometryB = "f78e099f-8bef-45e6-a48c-0b6a171ea048";
const criterionId = "mean-elevation";

const publication = {
  id: publicationId,
  criteria: [{ id: criterionId, name: "Mean elevation", description: "Mean terrain elevation", unit: "m" }],
  comparison: { alternatives: [
    { geometry_id: geometryA, name: "Jaén north", cells: [{ criterion_id: criterionId, value: 823.5, unit: "m", status: "available" }] },
    { geometry_id: geometryB, name: "Jaén south", cells: [{ criterion_id: criterionId, value: null, unit: "m", status: "insufficient_data" }] },
  ] },
};

const input = {
  normalizedAlternatives: [
    { draftId: "draft-a", gisSource: { provider: "cretevalley-gis", publicationId, geometryId: geometryA } },
    { draftId: "draft-b", gisSource: { provider: "cretevalley-gis", publicationId, geometryId: geometryB } },
  ],
  criteria: [{ id: "criterion-draft", name: "Mean elevation", children: [], gisSource: { provider: "cretevalley-gis", publicationId, criterionId } }],
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("verified GIS Issue sources", () => {
  it("binds every solar publication to the primary Issue geometry revision", () => {
    const expectedSnapshot = {
      projectId: "12345678-1234-4234-8234-123456789012",
      geometryId: geometryA,
      geometryRevision: 1,
      geometryFingerprint: "a".repeat(64),
    };
    const reference = {
      projectId: expectedSnapshot.projectId,
      geometryId: geometryA,
      geometryRevision: 1,
      geometryFingerprintFormat: "sha256-postgis-ewkb-v1",
      geometryFingerprint: expectedSnapshot.geometryFingerprint,
    };
    const publication = { source: { project_id: expectedSnapshot.projectId } };
    const alternative = {
      geometry_id: geometryA, geometry_revision: 1, geometry_fingerprint: expectedSnapshot.geometryFingerprint,
    };
    const matches = (nextReference = reference, nextPublication = publication, nextAlternative = alternative) =>
      solarReferenceMatchesFrozenGeometry({
        reference: nextReference, expectedSnapshot, publication: nextPublication, alternative: nextAlternative,
      });

    expect(matches()).toBe(true);
    expect(matches({ ...reference, geometryRevision: 2 })).toBe(false);
    expect(matches({ ...reference, geometryFingerprint: "b".repeat(64) })).toBe(false);
    expect(matches({ ...reference, projectId: "22345678-1234-4234-8234-123456789012" })).toBe(false);
    expect(matches({ ...reference, geometryFingerprintFormat: "sha256-solar-canonical-geojson-binary64-v1" })).toBe(false);
    expect(matches(reference, { source: { project_id: "22345678-1234-4234-8234-123456789012" } })).toBe(false);
    expect(matches(reference, publication, { ...alternative, geometry_revision: 2 })).toBe(false);
    expect(matches(reference, publication, { ...alternative, geometry_fingerprint: "b".repeat(64) })).toBe(false);
  });

  it("marks compatible GIS measurements per cell, preserving zero and leaving missing or incompatible values manual", () => {
    const resolved = resolveGisObjectiveCellCompatibility({
      source: {
        unit: "ha",
        values: [
          { draftId: "zero", value: 0, status: "available", unit: "ha" },
          { draftId: "manual", value: null, status: "missing_source", unit: "ha" },
          { draftId: "outside", value: 1852.99, status: "available", unit: "ha" },
          { draftId: "wrong-unit", value: 8, status: "available", unit: "km²" },
        ],
      },
      domain: { typeKey: "numericContinuous", definition: { min: 0, max: 10 } },
      apiModelKey: "topsis",
      evaluationStructureKey: "alternativeCriteriaMatrix",
    });

    expect(resolved.values.map(({ autoEvaluation, reason }) => ({ autoEvaluation, reason }))).toEqual([
      { autoEvaluation: true, reason: null },
      { autoEvaluation: false, reason: "missing_values" },
      { autoEvaluation: false, reason: "value_outside_domain" },
      { autoEvaluation: false, reason: "incompatible_units" },
    ]);
    expect(resolved.values[0].value).toBe(0);
    expect(resolved.values[1].value).toBeNull();
    expect(resolved.autoEvaluation).toBe(false);
  });

  it("retains partial measurements as provenance while preventing automatic evaluation", () => {
    const resolved = resolveGisObjectiveCellCompatibility({
      source: {
        unit: "m",
        values: [{ draftId: "partial", value: 0, status: "partial_data", unit: "m" }],
      },
      domain: { typeKey: "numericContinuous", definition: { min: 0, max: 10 } },
      apiModelKey: "topsis",
      evaluationStructureKey: "alternativeCriteriaMatrix",
    });

    expect(resolved.values[0]).toMatchObject({
      value: 0,
      status: "partial_data",
      autoEvaluation: false,
      reason: "partial_data",
    });
    expect(resolved.autoEvaluation).toBe(false);
  });

  it("keeps partial values visible in the GIS publication preview", () => {
    const preview = buildGisPublicationPreview({
      id: publicationId,
      criteria: [{ id: criterionId, name: "Mean elevation", unit: "m" }],
      comparison: { alternatives: [{
        geometry_id: geometryA,
        name: "North",
        cells: [{ criterion_id: criterionId, value: 0, unit: "m", status: "partial_data" }],
      }] },
    });

    expect(preview.alternatives[0].criteria[0]).toEqual({
      criterionId,
      value: 0,
      unit: "m",
      status: "partial_data",
    });
  });

  it("keeps all cells as references when the model or expression domain is incompatible", () => {
    const criterionId = "solar-irradiation-mean-pvgis6-sarah3-horizontal-2014-2024";
    const provenance = {
      kind: "solar_analysis_snapshot",
      snapshotId: "synthetic-snapshot",
      productId: "pvgis6.annual_irradiation.sarah3.horizontal.2014-2024",
    };
    const source = { criterionId, values: [{
      value: 1958.4970703125, status: "available", unit: "kWh/m²/year", provenance,
    }] };
    // `aras` is an enabled model key in the inspected Decision Models Service manifest.
    const manualModelResult = resolveGisObjectiveCellCompatibility({
      source,
      domain: { typeKey: "numericContinuous", definition: { min: 0, max: 5000 } },
      apiModelKey: "aras",
      evaluationStructureKey: "alternativeCriteriaMatrix",
    });
    const manualModelCell = manualModelResult.values[0];
    expect(manualModelResult.evaluationMode).toBe("expert");
    expect(manualModelCell).toMatchObject({
      value: 1958.4970703125, status: "available", unit: "kWh/m²/year",
      evaluationValue: null,
      autoEvaluation: false, reason: "unsupported_model_or_structure",
    });
    expect(manualModelCell.provenance).toEqual(provenance);
    expect(resolveGisObjectiveCellCompatibility({
      source,
      domain: { typeKey: "linguisticOrdinal", definition: { labels: [] } },
      apiModelKey: "topsis",
      evaluationStructureKey: "alternativeCriteriaMatrix",
    }).values[0]).toMatchObject({ autoEvaluation: false, reason: "numeric_continuous_domain_required" });
  });

  it("keeps verified measurements as references when expert evaluation is selected", () => {
    const resolved = resolveGisObjectiveCellCompatibility({
      source: { unit: "m", values: [{ value: 823.5, referenceValue: 823.5, evaluationValue: 823.5, status: "available", unit: "m", evaluationEligible: true }] },
      domain: { typeKey: "numericContinuous", definition: { min: 0, max: 1000 } },
      apiModelKey: "topsis",
      evaluationStructureKey: "alternativeCriteriaMatrix",
      evaluationMode: "expert",
    });

    expect(resolved).toMatchObject({ evaluationMode: "expert", autoEvaluation: false, reason: "expert_evaluation_selected" });
    expect(resolved.values[0]).toMatchObject({
      value: 823.5, referenceValue: 823.5, evaluationValue: null,
      evaluationEligible: true, autoEvaluation: false, reason: "expert_evaluation_selected",
    });
  });

  it("keeps a GIS criterion that became a parent as reference only", () => {
    const resolved = resolveGisObjectiveCellCompatibility({
      source: { unit: "m", values: [{ value: 823.5, referenceValue: 823.5, evaluationValue: 823.5, status: "available", unit: "m", evaluationEligible: true }] },
      domain: { typeKey: "numericContinuous", definition: { min: 0, max: 1000 } },
      apiModelKey: "topsis",
      evaluationStructureKey: "alternativeCriteriaMatrix",
      referenceOnly: true,
    });

    expect(resolved).toMatchObject({ referenceOnly: true, evaluationMode: "objective", autoEvaluation: false, reason: "criterion_is_parent" });
    expect(resolved.values[0]).toMatchObject({
      value: 823.5,
      referenceValue: 823.5,
      evaluationValue: null,
      evaluationEligible: true,
      autoEvaluation: false,
      reason: "criterion_is_parent",
    });
  });

  it("stores compact Mongo references and leaves legacy Issues without GIS", async () => {
    const id = () => new mongoose.Types.ObjectId();
    const ownerId = id();
    const baseIssue = {
      ownerId,
      createdBy: ownerId,
      model: id(),
      apiModelKey: "topsis",
      apiEndpoint: { method: "POST", path: "/solve" },
      name: "GIS snapshot test",
      evaluationStructureKey: "alternativeCriteriaMatrix",
      description: "Development only.",
    };
    const alternativeId = id();
    const partialAlternativeId = id();
    const criterionId = id();
    const issue = new Issue({
      ...baseIssue,
      gisIntegration: {
        provider: "cretevalley-gis",
        publicationIds: [publicationId],
        alternatives: [
          { alternative: alternativeId, publicationId, geometryId: geometryA, sourceName: "Jaén north" },
          { alternative: partialAlternativeId, publicationId, geometryId: geometryB, sourceName: "Jaén south" },
        ],
        criteria: [{
          criterion: criterionId,
          publicationId,
          gisCriterionId: "mean-elevation",
          sourceName: "Mean elevation",
          unit: "m",
          autoEvaluation: false,
          reason: "partial_data",
          values: [
            { alternative: alternativeId, value: 823.5, status: "available", unit: "m", geometryId: geometryA },
            {
              alternative: partialAlternativeId,
              value: 0,
              status: "partial_data",
              unit: "m",
              geometryId: geometryB,
              provenance: { calculatedAt: "2026-12-01T10:00:00+00:00", quality: { valid_pixel_count: 1 } },
              autoEvaluation: false,
              reason: "partial_data",
            },
          ],
        }],
      },
    });
    await expect(issue.validate()).resolves.toBeUndefined();
    expect(issue.gisIntegration.criteria[0].values[0].value).toBe(823.5);
    expect(issue.gisIntegration.criteria[0].values[1]).toMatchObject({
      value: 0,
      status: "partial_data",
      autoEvaluation: false,
      reason: "partial_data",
      provenance: { calculatedAt: "2026-12-01T10:00:00+00:00", quality: { valid_pixel_count: 1 } },
    });
    expect(new Issue(baseIssue).gisIntegration).toBeNull();
  });

  it("keeps stable GIS references but drops browser-supplied numerical cells", () => {
    const normalized = normalizeCreateIssueInput({
      issueName: "GIS test issue",
      issueDescription: "Synthetic local development issue.",
      selectedModelId: "0123456789abcdef01234567",
      alternatives: [
        { id: "draft-a", name: "Jaén north", gisSource: { provider: "cretevalley-gis", publicationId, publicationIds: [publicationId, secondPublicationId], geometryId: geometryA, criterionValues: [{ criterionId, value: 999999 }] } },
        { id: "draft-b", name: "Jaén south", gisSource: { provider: "cretevalley-gis", publicationId, geometryId: geometryB } },
      ],
      criteria: [{ id: "criterion-draft", name: "Mean elevation", type: "benefit", children: [], gisSource: { provider: "cretevalley-gis", publicationId, criterionId } }],
      addedExperts: ["expert@example.test"],
      expressionDomainConfig: { mode: "global", globalDomainId: "0123456789abcdef01234567" },
    });
    expect(normalized.normalizedAlternatives[0]).toMatchObject({
      draftId: "draft-a",
      gisSource: { publicationId, publicationIds: [publicationId, secondPublicationId], geometryId: geometryA },
    });
    expect(normalized.normalizedAlternatives[0].gisSource).not.toHaveProperty("criterionValues");
    expect(normalized.criteria[0].gisSource).toEqual({ provider: "cretevalley-gis", publicationId, criterionId });
  });

  it("preserves a GIS evaluation mode on a parent criterion and defaults legacy leaves to objective", () => {
    const normalized = normalizeCreateIssueInput({
      issueName: "GIS evaluation mode",
      issueDescription: "Synthetic mode preservation.",
      selectedModelId: "0123456789abcdef01234567",
      alternatives: [{ name: "Option A" }, { name: "Option B" }],
      addedExperts: ["expert@example.test"],
      criteria: [{
        id: "gis-parent",
        name: "GIS criterion",
        type: "benefit",
        gisEvaluationMode: "expert",
        gisSource: { provider: "cretevalley-gis", publicationId, criterionId },
        children: [{ id: "manual-child", name: "Manual child", type: "benefit", children: [] }],
      }],
      expressionDomainConfig: { mode: "global", globalDomainId: "0123456789abcdef01234567" },
    });
    expect(normalized.criteria[0]).toMatchObject({ gisEvaluationMode: "expert", gisSource: { criterionId }, children: [{ id: "manual-child" }] });

    const legacy = normalizeCreateIssueInput({
      issueName: "Legacy GIS evaluation mode",
      issueDescription: "Legacy behavior stays objective.",
      selectedModelId: "0123456789abcdef01234567",
      alternatives: [{ name: "Option A" }, { name: "Option B" }],
      addedExperts: ["expert@example.test"],
      criteria: [{ id: "gis-leaf", name: "GIS criterion", type: "benefit", children: [], gisSource: { provider: "cretevalley-gis", publicationId, criterionId } }],
      expressionDomainConfig: { mode: "global", globalDomainId: "0123456789abcdef01234567" },
    });
    expect(legacy.criteria[0].gisEvaluationMode).toBe("objective");
  });

  it("re-fetches values from GIS and preserves missing cells as null", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("GIS_INTEGRATION_ENABLED", "true");
    vi.stubEnv("GIS_SERVICE_URL", "http://gis-backend:7200");
    vi.stubEnv("GIS_SERVICE_TOKEN", "a".repeat(64));
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(publication), { status: 200 })));
    const resolved = await resolveGisIssueSourcesOrThrow({ input, ownerUserId: "a".repeat(24) });
    expect(resolved.criteria[0].values).toMatchObject([
      { value: 823.5, status: "available", unit: "m", geometryId: geometryA },
      { value: null, status: "insufficient_data", unit: "m", geometryId: geometryB },
    ]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][1].headers).toMatchObject({
      "X-GIS-Service-Token": "a".repeat(64),
      "X-GIS-Actor-User": "a".repeat(24),
    });
  });

  it("verifies a GIS source that remains attached to a criterion parent", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("GIS_INTEGRATION_ENABLED", "true");
    vi.stubEnv("GIS_SERVICE_URL", "http://gis-backend:7200");
    vi.stubEnv("GIS_SERVICE_TOKEN", "a".repeat(64));
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(publication), { status: 200 })));
    const parentInput = {
      ...input,
      criteria: [{ ...input.criteria[0], children: [{ id: "manual-child", name: "Context", children: [] }] }],
    };

    const resolved = await resolveGisIssueSourcesOrThrow({ input: parentInput, ownerUserId: "a".repeat(24) });
    expect(resolved.criteria).toHaveLength(1);
    expect(resolved.criteria[0]).toMatchObject({ draftId: "criterion-draft", criterionId, sourceName: "Mean elevation" });
  });

  it("maps draft IDs for every persisted criterion level while retaining only leaves for evaluation", async () => {
    const savedIds = [];
    const save = vi.spyOn(Criterion.prototype, "save").mockImplementation(async function saveCriterion() {
      savedIds.push(this._id);
      return this;
    });
    const leafCriteria = [];
    const criterionByDraftId = new Map();
    await createCriteriaRecursively({
      issueId: new mongoose.Types.ObjectId(),
      nodes: [{ id: "gis-parent", name: "GIS criterion", type: "benefit", children: [{ id: "manual-child", name: "Context", type: "benefit", children: [] }] }],
      leafCriteria,
      criterionByDraftId,
    });

    expect(save).toHaveBeenCalledTimes(2);
    expect(criterionByDraftId.get("gis-parent")).toEqual(savedIds[0]);
    expect(criterionByDraftId.get("manual-child")).toEqual(savedIds[1]);
    expect(leafCriteria.map((criterion) => criterion.name)).toEqual(["Context"]);
  });

  it("preserves finite partial values and analysis provenance without marking them available", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("GIS_INTEGRATION_ENABLED", "true");
    vi.stubEnv("GIS_SERVICE_URL", "http://gis-backend:7200");
    vi.stubEnv("GIS_SERVICE_TOKEN", "a".repeat(64));
    const partialPublication = {
      ...publication,
      comparison: { alternatives: publication.comparison.alternatives.map((alternative) => alternative.geometry_id === geometryB
        ? { ...alternative, cells: [{
          criterion_id: criterionId,
          value: 0,
          unit: "m",
          status: "partial_data",
          definition_version: "1.0.0",
          provenance: {
            method: "stored-zonal-statistics-and-pixel-counts",
            analysis_uuid: "e0000000-0000-4000-8000-000000000001",
            analysis_result_fingerprint: "b".repeat(64),
            analysis_schema_version: "terrain-zonal-1.1-style-v1",
            analysis_algorithm_version: "zonal:1.1;derivatives:fixture;Horn",
            calculated_at: "2026-12-01T10:00:00+00:00",
            source: "Synthetic terrain fixture",
            resolution_m: 30,
            crs: "EPSG:32635",
            data_status: "partial_data",
            quality: { valid_pixel_count: 1, included_pixel_count: 2, valid_coverage_percent: 50 },
            warnings: ["Only one sampled cell is valid."],
          },
        }] }
        : alternative) },
    };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(partialPublication), { status: 200 })));

    const resolved = await resolveGisIssueSourcesOrThrow({ input, ownerUserId: "a".repeat(24) });

    expect(resolved.criteria[0].values[1]).toMatchObject({
      value: 0,
      status: "partial_data",
      provenance: {
        calculatedAt: "2026-12-01T10:00:00+00:00",
        analysisSchemaVersion: "terrain-zonal-1.1-style-v1",
        dataStatus: "partial_data",
        quality: { valid_pixel_count: 1, included_pixel_count: 2 },
        warnings: ["Only one sampled cell is valid."],
      },
    });
    const compatible = resolveGisObjectiveCellCompatibility({
      source: resolved.criteria[0],
      domain: { typeKey: "numericContinuous", definition: { min: 0, max: 10 } },
      apiModelKey: "topsis",
      evaluationStructureKey: "alternativeCriteriaMatrix",
    });
    expect(compatible.values[1]).toMatchObject({ value: 0, status: "partial_data", autoEvaluation: false, reason: "partial_data" });
  });

  it("does not use the integration outside local development", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("GIS_INTEGRATION_ENABLED", "true");
    vi.stubEnv("GIS_SERVICE_URL", "");
    vi.stubEnv("GIS_SERVICE_TOKEN", "");
    await expect(resolveGisIssueSourcesOrThrow({ input }))
      .rejects.toMatchObject({ statusCode: 403, code: "GIS_INTEGRATION_DISABLED" });
  });
});
