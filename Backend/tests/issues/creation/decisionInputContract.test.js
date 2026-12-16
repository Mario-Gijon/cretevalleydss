import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeCreateIssueInput } from "../../../modules/issues/creation/normalizeCreateIssueInput.js";
import { resolveExpressionDomainConfigByLeafCriteriaOrThrow } from "../../../modules/expressionDomains/resolveIssueDomainAssignments.js";
import { normalizeObjectiveValueCapabilities } from "../../../modules/decisionPlugins/objectiveValueCapabilities.js";
import {
  assertObjectiveCriteriaReadyOrThrow, buildObjectiveCompatibilityPreview,
  resolveObjectiveCriterionContract, summarizeObjectiveMatrix,
} from "../../../modules/gisIntegration/resolveObjectiveCriterionContract.js";
import { resolveGisIssueSourcesOrThrow } from "../../../modules/gisIntegration/resolveGisIssueSources.js";
import { buildManifestTechnicalProjection, validateSyncableManifestModel } from "../../../services/modelApi/modelManifest.mapper.js";
import { Criterion } from "../../../models/Criteria.js";
import { Issue } from "../../../models/Issues.js";

const publicationId = "c7a39d4d-0f09-4e87-aac2-a67a1fd84625";
const geometryA = "a27e810d-4fe5-4ad9-9348-9067f680f4f3";
const geometryB = "f78e099f-8bef-45e6-a48c-0b6a171ea048";
const gisSource = (geometryId) => ({ provider: "cretevalley-gis", publicationId, geometryId });
const criterionSource = { provider: "cretevalley-gis", publicationId, criterionId: "geometry-area-ha" };
const capability = {
  version: 1, inputContractVersions: [2], representations: ["physicalNumeric"],
  evaluationStructureKeys: ["alternativeCriteriaMatrix"], supportsMixed: true,
  numericConstraints: { finite: true, sign: "modelValidation" }, missingDataPolicy: "reject",
  constantPolicy: "modelValidation", tiePolicy: "modelValidation", executionEnabled: false,
};
const model = {
  apiModelKey: "topsis", modelKind: "issue", evaluationStructureKey: "alternativeCriteriaMatrix",
  objectiveValueCapabilities: capability,
};
const structure = { key: "alternativeCriteriaMatrix", objectiveConfigurationContractVersions: [2] };
const alternatives = [
  { draftId: "a", gisSource: gisSource(geometryA) },
  { draftId: "b", gisSource: gisSource(geometryB) },
];
const criterion = { id: "c", name: "Area", type: "benefit", evaluationMode: "objective", gisSource: criterionSource, children: [] };
const rawInput = (overrides = {}) => ({
  inputContractVersion: 2, issueName: "Synthetic issue", issueDescription: "Isolated fixture",
  selectedModelId: "0123456789abcdef01234567",
  alternatives: alternatives.map((a) => ({ id: a.draftId, name: a.draftId, gisSource: a.gisSource })),
  criteria: [criterion], addedExperts: ["expert@example.test"], ...overrides,
});
const source = () => ({
  draftId: "c", unit: "ha", definitionAvailable: true, definitionVersion: "1.0.0", catalogVersion: "objective-criteria-1.1.0",
  values: alternatives.map((a, i) => ({
    draftId: a.draftId, geometryId: a.gisSource.geometryId, publicationId,
    value: i, referenceValue: i, evaluationValue: i, unit: "ha", status: "available",
    publicationSchemaVersion: "objective-comparison-publication-1.3", publicationSourceKind: "issue_preparation",
    preparationFingerprint: "a".repeat(64), geometryRevision: 1, geometryFingerprint: "b".repeat(64),
    evaluationEligible: true, eligibilityPolicyId: "area-v1", eligibilityPolicyVersion: "1",
    dataStatus: "available", comparability: { state: "comparable" },
  })),
});
const resolve = (overrides = {}) => resolveObjectiveCriterionContract({
  criterion, source: source(), alternatives, model, structure, mixed: false, ...overrides,
});
const codes = (report) => report.blockingIssues.map((item) => item.code);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("versioned decision inputs", () => {
  it("accepts objective leaves without domains and keeps expert-only domain assignments", () => {
    const onlyObjective = normalizeCreateIssueInput(rawInput());
    expect(onlyObjective.expressionDomainConfig).toBeNull();
    expect(onlyObjective.criteria[0].evaluationMode).toBe("objective");
    const expert = { id: "e", name: "Expert criterion", type: "cost", evaluationMode: "expert", children: [] };
    const mixed = normalizeCreateIssueInput(rawInput({
      criteria: [{ id: "parent", name: "Group", type: "benefit", children: [criterion, expert] }],
      expressionDomainConfig: { mode: "byCriterion", domainsByCriterion: { "Expert criterion": "domain" } },
    }));
    const assignment = resolveExpressionDomainConfigByLeafCriteriaOrThrow({
      expressionDomainConfig: mixed.expressionDomainConfig,
      leafCriteria: [{ name: expert.name }], requiresHomogeneousExpressionDomains: false,
    });
    expect([...assignment.domainIdByCriterionName]).toEqual([["Expert criterion", "domain"]]);
    expect(mixed.criteria[0].evaluationMode).toBeUndefined();
  });

  it("rejects ambiguous modes, forged values, missing identities and unsupported versions", () => {
    for (const change of [
      { inputContractVersion: 3 }, { inputContractVersion: null },
      { criteria: [{ ...criterion, evaluationMode: undefined }] },
      { criteria: [{ ...criterion, gisSource: null }] },
      { criteria: [{ ...criterion, value: 999 }] },
      { criteria: [{ ...criterion, gisEvaluationMode: "expert" }] },
      { criteria: [{ ...criterion, id: "" }] },
      { alternatives: [{ id: "a", name: "A", gisSource: gisSource(geometryA) }, { id: "a", name: "B" }] },
      { expressionDomainConfig: { mode: "global", globalDomainId: "fake" } },
    ]) expect(() => normalizeCreateIssueInput(rawInput(change))).toThrow();
  });

  it("keeps the legacy contract when the version is absent", () => {
    const legacy = rawInput({
      inputContractVersion: undefined,
      criteria: [{ ...criterion, evaluationMode: undefined }],
      expressionDomainConfig: { mode: "global", globalDomainId: "domain" },
    });
    const normalized = normalizeCreateIssueInput(legacy);
    expect(normalized.inputContractVersion).toBeUndefined();
    expect(normalized.criteria[0].gisEvaluationMode).toBe("objective");
    expect(normalized.expressionDomainConfig.globalDomainId).toBe("domain");
  });

  it("persists version and leaf mode without creating a fictitious domain", () => {
    const doc = new Issue({ inputContractVersion: 2 });
    const leaf = new Criterion({ evaluationMode: "objective", expressionDomain: null });
    expect(doc.toObject().inputContractVersion).toBe(2);
    expect(leaf.toObject()).toMatchObject({ evaluationMode: "objective", expressionDomain: null });
    expect(new Issue().toObject()).not.toHaveProperty("inputContractVersion");
    expect(new Criterion().toObject()).not.toHaveProperty("evaluationMode");
  });
});

describe("objective evidence and compatibility", () => {
  it("uses only the authorized value, including legitimate zero, and blocks execution", () => {
    const verified = source();
    verified.values[0].referenceValue = 15;
    const report = resolve({ source: verified });
    expect(report.measurements[0]).toMatchObject({ referenceValue: 15, evaluationValue: 0, eligible: true });
    expect(report.admittedMode).toBe("objective");
    expect(report.creationAllowed).toBe(false);
    expect(codes(report)).toContain("OBJECTIVE_EXECUTION_NOT_ENABLED");
    expect(() => assertObjectiveCriteriaReadyOrThrow([report])).toThrow();
  });

  it("blocks missing manual alternatives and never substitutes zero or a preference", () => {
    const report = resolve({ alternatives: [...alternatives, { draftId: "manual" }] ,
      source: { ...source(), values: [...source().values, { draftId: "manual", status: "missing_source" }] } });
    expect(report.totalAlternatives).toBe(3);
    expect(report.missingAlternatives).toEqual(["manual"]);
    expect(report.measurements[2]).toMatchObject({ evaluationValue: null, eligible: false });
    expect(codes(report)).toContain("OBJECTIVE_MEASUREMENT_MISSING");
    expect(report.admittedMode).toBeNull();
  });

  it.each([
    [{ unit: "m" }, "OBJECTIVE_UNIT_MISMATCH"],
    [{ status: "partial_data", evaluationEligible: false }, "OBJECTIVE_NOT_ELIGIBLE"],
    [{ dataStatus: "coverage_unverified" }, "OBJECTIVE_NOT_ELIGIBLE"],
    [{ evaluationEligible: false }, "OBJECTIVE_NOT_ELIGIBLE"],
    [{ comparability: { state: "incompatible" } }, "OBJECTIVE_COMPARABILITY_UNVERIFIED"],
    [{ evaluationValue: Infinity }, "OBJECTIVE_VALUE_NOT_FINITE"],
    [{ referenceValue: NaN }, "OBJECTIVE_VALUE_NOT_FINITE"],
    [{ geometryId: geometryB }, "OBJECTIVE_SOURCE_UNVERIFIED"],
    [{ preparationFingerprint: null }, "OBJECTIVE_PUBLICATION_UNVERIFIED"],
    [{ publicationSchemaVersion: "objective-comparison-publication-1.1" }, "OBJECTIVE_PUBLICATION_UNVERIFIED"],
    [{ geometryRevision: null }, "OBJECTIVE_PUBLICATION_UNVERIFIED"],
  ])("rejects invalid verified cells %j", (change, code) => {
    const verified = source();
    Object.assign(verified.values[0], change);
    const report = resolve({ source: verified });
    expect(codes(report)).toContain(code);
    expect(report.measurements[0].evaluationValue).toBeNull();
  });

  it("rejects different scientific sources even with matching units", () => {
    const verified = source();
    verified.values[1].publicationId = "another-publication";
    expect(codes(resolve({ source: verified }))).toContain("OBJECTIVE_SOURCES_INCOMPARABLE");
  });

  it("requires compatible model, structure, mixed support and implemented execution", () => {
    expect(codes(resolve({ model: { ...model, objectiveValueCapabilities: null } }))).toContain("OBJECTIVE_MODEL_UNSUPPORTED");
    expect(codes(resolve({ structure: { key: "other" } }))).toContain("OBJECTIVE_STRUCTURE_UNSUPPORTED");
    expect(codes(resolve({ mixed: true, model: { ...model, objectiveValueCapabilities: { ...capability, supportsMixed: false } } }))).toContain("MIXED_MODES_UNSUPPORTED");
    expect(resolve({ model: { ...model, objectiveValueCapabilities: { ...capability, executionEnabled: true } } }).creationAllowed).toBe(false);
  });

  it("reports constant and zero columns and never silently removes them", () => {
    const verified = source();
    verified.values.forEach((v) => { v.referenceValue = 0; v.evaluationValue = 0; });
    const report = resolve({ source: verified });
    expect(report.warnings.map((w) => w.code)).toContain("OBJECTIVE_ZERO_COLUMN");
    expect(summarizeObjectiveMatrix([report])[0].code).toBe("OBJECTIVE_MATRIX_NO_DISCRIMINATION");
    expect(report.measurements).toHaveLength(2);
    expect(codes(resolve({ source: verified, model: { ...model, objectiveValueCapabilities: { ...capability, constantPolicy: "reject" } } }))).toContain("OBJECTIVE_CONSTANT_REJECTED");
  });

  it("reports expert references without converting them into preferences", () => {
    const reports = buildObjectiveCompatibilityPreview({
      criteria: [{ ...criterion, evaluationMode: "expert" }], alternatives,
      resolved: { criteria: [source()] }, model, structure,
    });
    expect(reports[0]).toMatchObject({ requestedMode: "expert", admittedMode: "expert" });
    expect(reports[0].measurements).toHaveLength(2);
    expect(reports[0].measurements[0]).toMatchObject({ alternativeId: "a", referenceValue: 0, unit: "ha" });
    expect(reports[0].measurements[0]).not.toHaveProperty("evaluationValue");
    expect(reports[0].objectiveOption).toMatchObject({ modelCompatible: true, executionReady: false });
  });

  it("offers objective modes only for declared capabilities and considers mixed selections", () => {
    const noMixed = { ...model, objectiveValueCapabilities: { ...capability, supportsMixed: false } };
    const expert = { ...criterion, evaluationMode: "expert" };
    const manual = { id: "manual", name: "Manual", evaluationMode: "expert", children: [] };
    const preview = (selectedModel, criteria) => buildObjectiveCompatibilityPreview({
      criteria, alternatives, resolved: { criteria: [source()] }, model: selectedModel, structure,
    });
    expect(preview({ ...model, objectiveValueCapabilities: null }, [expert])[0].objectiveOption.modelCompatible).toBe(false);
    expect(preview(noMixed, [expert, manual])[0].objectiveOption).toMatchObject({
      modelCompatible: false, bulkModelCompatible: false,
    });
    expect(preview(noMixed, [expert, { ...expert, id: "other" }])[0].objectiveOption).toMatchObject({
      modelCompatible: false, bulkModelCompatible: true,
    });
  });

  it("reports invalid draft modes and unavailable expert models without admitting them", () => {
    const reports = buildObjectiveCompatibilityPreview({
      criteria: [{ ...criterion, evaluationMode: "invalid" }, { ...criterion, id: "e", evaluationMode: "expert" }],
      alternatives, resolved: null, model: null, structure: null,
    });
    expect(reports[0]).toMatchObject({ admittedMode: null, modelCompatible: false });
    expect(codes(reports[0])).toContain("DECISION_INPUT_MODE_INVALID");
    expect(reports[1]).toMatchObject({ admittedMode: null, modelCompatible: false });
    expect(codes(reports[1])).toContain("EXPERT_MODEL_UNAVAILABLE");
  });
});

describe("objective capability manifests", () => {
  it("preserves valid metadata and rejects malformed declarations", () => {
    expect(normalizeObjectiveValueCapabilities(capability, model)).toEqual(capability);
    for (const invalid of [{ ...capability, version: 9 }, { ...capability, supportsMixed: "true" },
      { ...capability, numericConstraints: { finite: false, sign: "any" } },
      { ...capability, evaluationStructureKeys: ["other"] }, { ...capability, missingDataPolicy: "zero" }]) {
      expect(() => normalizeObjectiveValueCapabilities(invalid, model)).toThrow();
      expect(validateSyncableManifestModel({ ...model, objectiveValueCapabilities: invalid })).toContain("objectiveValueCapabilities");
    }
    expect(buildManifestTechnicalProjection(model).objectiveValueCapabilities).toEqual(capability);
    expect(buildManifestTechnicalProjection({ ...model, objectiveValueCapabilities: undefined }).objectiveValueCapabilities).toBeNull();
  });
});

describe("GIS verification before objective validation", () => {
  function publication() {
    const policy = { policy_id: "geometry-area-geometry-only-v1", policy_version: "objective-evaluation-policy-1.0.0",
      requires_analysis: false, requires_complete_valid_footprint: false, minimum_valid_samples: 0, requires_directional_samples: false };
    return {
      id: publicationId, publication_schema_version: "objective-comparison-publication-1.3",
      source: { kind: "issue_preparation", project_id: geometryA },
      preparation_identity: { format_version: "issue-preparation-sha256-v2", algorithm: "sha256-canonical-json-v1",
        objective_policy_version: "objective-evaluation-policy-1.0.0", catalog_versions: { objective: "objective-criteria-1.1.0" },
        actor_user_id: "a".repeat(24), fingerprint: "a".repeat(64) },
      criteria: [{ id: "geometry-area-ha", name: "Area", unit: "ha", definition_version: "1.0.0", eligibility_policy: policy }],
      comparison: { catalog_version: "objective-criteria-1.1.0", alternatives: alternatives.map((a, i) => ({
        geometry_id: a.gisSource.geometryId, geometry_revision: 1, geometry_fingerprint: "a".repeat(64),
        geometry_type: "Polygon", geometry_snapshot: { type: "Polygon", coordinates: [] },
        cells: [{ criterion_id: "geometry-area-ha", value: i, reference_value: i, evaluation_value: i,
          evaluation_eligible: true, evaluation_reason: null, eligibility_policy_id: policy.policy_id,
          eligibility_policy_version: policy.policy_version, status: "available", data_status: "available",
          comparability: { state: "comparable" }, unit: "ha" }],
      })) },
    };
  }
  function setup(document, status = 200) {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("GIS_INTEGRATION_ENABLED", "true");
    vi.stubEnv("GIS_SERVICE_URL", "http://gis-backend:7200");
    vi.stubEnv("GIS_SERVICE_TOKEN", "a".repeat(64));
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(document), { status })));
  }
  const input = { normalizedAlternatives: alternatives, criteria: [criterion] };
  it("uses re-fetched publication values and rejects tampering or denied access", async () => {
    setup(publication());
    const resolved = await resolveGisIssueSourcesOrThrow({ input, ownerUserId: "a".repeat(24) });
    expect(resolve({ source: resolved.criteria[0] }).eligibleMeasurements).toBe(2);
    const changed = publication();
    changed.comparison.alternatives[0].cells[0].evaluation_value = 999;
    setup(changed);
    await expect(resolveGisIssueSourcesOrThrow({ input, ownerUserId: "a".repeat(24) })).rejects.toThrow();
    setup(publication(), 403);
    await expect(resolveGisIssueSourcesOrThrow({ input, ownerUserId: "b".repeat(24) })).rejects.toThrow();
  });
});
