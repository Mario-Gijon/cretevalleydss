import { afterEach, describe, expect, it, vi } from "vitest";

import { Criterion } from "../../../models/Criteria.js";
import { IssueExpressionDomain } from "../../../models/IssueExpressionDomains.js";
import { Issue } from "../../../models/Issues.js";
import { IssueStateSnapshot } from "../../../models/IssueStateSnapshots.js";
import { prepareIssueCreation } from "../../../modules/issues/creation/createIssue.js";
import { setupMongoDbTestHooks } from "../../setup/database.js";
import {
  buildCreateIssueInfo, createConfirmedUser, createExpressionDomainFixture,
  createIssueModel, persistPreparedIssueCreationInTransaction,
} from "../../setup/fixtures.js";

// The test database is an isolated in-memory replica set.
setupMongoDbTestHooks();
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const executableCapability = {
  version: 1, inputContractVersions: [2], representations: ["physicalNumeric"],
  evaluationStructureKeys: ["alternativeCriteriaMatrix"], supportsMixed: true,
  numericConstraints: { finite: true, sign: "modelValidation" }, missingDataPolicy: "reject",
  constantPolicy: "modelValidation", tiePolicy: "modelValidation", executionEnabled: true,
};

function syntheticPublication(owner) {
  const publicationId = "c7a39d4d-0f09-4e87-aac2-a67a1fd84625";
  const geometryIds = ["a27e810d-4fe5-4ad9-9348-9067f680f4f3", "f78e099f-8bef-45e6-a48c-0b6a171ea048"];
  const policy = { policy_id: "geometry-area-geometry-only-v1", policy_version: "objective-evaluation-policy-1.0.0",
    requires_analysis: false, requires_complete_valid_footprint: false, minimum_valid_samples: 0, requires_directional_samples: false };
  const publication = {
    id: publicationId, publication_schema_version: "objective-comparison-publication-1.3",
    source: { kind: "issue_preparation", project_id: geometryIds[0] },
    preparation_identity: { format_version: "issue-preparation-sha256-v2", algorithm: "sha256-canonical-json-v1",
      objective_policy_version: "objective-evaluation-policy-1.0.0", catalog_versions: { objective: "objective-criteria-1.1.0" },
      actor_user_id: String(owner._id), fingerprint: "a".repeat(64) },
    criteria: [{ id: "geometry-area-ha", name: "Area", unit: "ha", definition_version: "1.0.0", eligibility_policy: policy }],
    comparison: { catalog_version: "objective-criteria-1.1.0", alternatives: geometryIds.map((id, i) => ({
      geometry_id: id, geometry_revision: 1, geometry_fingerprint: "a".repeat(64),
      geometry_type: "Polygon", geometry_snapshot: { type: "Polygon", coordinates: [] },
      cells: [{ criterion_id: "geometry-area-ha", value: i, reference_value: i, evaluation_value: i,
        evaluation_eligible: true, evaluation_reason: null, eligibility_policy_id: policy.policy_id,
        eligibility_policy_version: policy.policy_version, status: "available", data_status: "available",
        comparability: { state: "comparable" }, unit: "ha" }],
    })) },
  };
  return { publicationId, geometryIds, publication };
}

describe("versioned issue persistence", () => {
  it("persists expert leaves and their real domain snapshots", async () => {
    const owner = await createConfirmedUser();
    const expert = await createConfirmedUser();
    const model = await createIssueModel({ objectiveValueCapabilities: executableCapability });
    const domain = await createExpressionDomainFixture({ userId: owner._id });
    const issueInfo = buildCreateIssueInfo({
      inputContractVersion: 2, selectedModelId: model._id, globalDomainId: domain._id,
      addedExperts: [expert.email],
      alternatives: [{ id: "a", name: "Alpha" }, { id: "b", name: "Beta" }],
      criteria: [{ id: "group", name: "Group", type: "group", children: [
        { id: "leaf", name: "Quality", type: "benefit", evaluationMode: "expert", children: [] },
      ] }],
    });
    await expect(prepareIssueCreation({ issueInfo, ownerUserId: owner._id }))
      .rejects.toMatchObject({ code: "DECISION_INPUT_CONTRACT_DISABLED" });
    const prepared = await prepareIssueCreation({ issueInfo, ownerUserId: owner._id, allowExperimentalDecisionInput: true });
    await persistPreparedIssueCreationInTransaction(prepared);
    const issue = await Issue.findOne().lean();
    const criteria = await Criterion.find({ issue: issue._id }).lean();
    const snapshots = await IssueExpressionDomain.find({ issue: issue._id }).lean();
    expect(issue.inputContractVersion).toBe(2);
    expect(criteria.find((c) => !c.isLeaf)).not.toHaveProperty("evaluationMode");
    expect(criteria.find((c) => c.isLeaf)).toMatchObject({
      evaluationMode: "expert", expressionDomain: snapshots[0]._id,
    });
    expect(String(snapshots[0].sourceDomain)).toBe(String(domain._id));
    const state = (await IssueStateSnapshot.findOne({ issue: issue._id, snapshotType: "creation" }).lean()).state;
    expect(state.issue.inputContractVersion).toBe(2);
    expect(state.criteria.find((c) => c.isLeaf).evaluationMode).toBe("expert");
    expect(state.model.objectiveValueCapabilities).toMatchObject(executableCapability);
  });

  it("persists version 2 GIS expert references without automatic evaluations", async () => {
    const owner = await createConfirmedUser();
    const expert = await createConfirmedUser();
    const model = await createIssueModel({ apiModelKey: "topsis", objectiveValueCapabilities: executableCapability });
    const domain = await createExpressionDomainFixture({ userId: owner._id });
    const { publicationId, geometryIds, publication } = syntheticPublication(owner);
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("GIS_INTEGRATION_ENABLED", "true");
    vi.stubEnv("GIS_SERVICE_URL", "http://gis-backend:7200");
    vi.stubEnv("GIS_SERVICE_TOKEN", "a".repeat(64));
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(publication))));
    const issueInfo = buildCreateIssueInfo({
      inputContractVersion: 2, selectedModelId: model._id, globalDomainId: domain._id,
      addedExperts: [expert.email],
      alternatives: geometryIds.map((geometryId, i) => ({ id: `a${i}`, name: `Area ${i}`,
        gisSource: { provider: "cretevalley-gis", publicationId, geometryId } })),
      criteria: [{ id: "group", name: "Area group", type: "benefit",
        gisSource: { provider: "cretevalley-gis", publicationId, criterionId: "geometry-area-ha" },
        children: [{ id: "area", name: "Area", type: "benefit", evaluationMode: "expert", children: [],
          gisSource: { provider: "cretevalley-gis", publicationId, criterionId: "geometry-area-ha" } }] }],
    });
    const prepared = await prepareIssueCreation({ issueInfo, ownerUserId: owner._id, allowExperimentalDecisionInput: true });
    await persistPreparedIssueCreationInTransaction(prepared);
    const issue = await Issue.findOne().lean();
    const parentReference = issue.gisIntegration.criteria.find((item) => item.referenceOnly);
    expect(parentReference).toMatchObject({ autoEvaluation: false, reason: "parent_criterion" });
    expect(parentReference).not.toHaveProperty("evaluationMode");
    expect(parentReference.values.every((cell) => cell.evaluationValue === null && cell.autoEvaluation === false)).toBe(true);
    const reference = issue.gisIntegration.criteria.find((item) => item.evaluationMode === "expert");
    expect(reference).toMatchObject({ evaluationMode: "expert", autoEvaluation: false, gisCriterionId: "geometry-area-ha", unit: "ha" });
    expect(reference.values).toHaveLength(2);
    expect(reference.values.map((cell) => cell.referenceValue)).toEqual([0, 1]);
    for (const cell of reference.values) {
      expect(cell).toMatchObject({ publicationId, autoEvaluation: false, evaluationValue: null });
      expect(cell.reason).toBe("expert_evaluation_selected");
      expect(cell.alternative).toBeTruthy();
    }
    const criterion = await Criterion.findOne({ issue: issue._id, isLeaf: true }).lean();
    expect(criterion.evaluationMode).toBe("expert");
    expect(criterion.expressionDomain).toBeTruthy();
  });

  it("blocks a verified objective issue before writing any issue or domain snapshots", async () => {
    const owner = await createConfirmedUser();
    const expert = await createConfirmedUser();
    const model = await createIssueModel({
      objectiveValueCapabilities: {
        version: 1, inputContractVersions: [2], representations: ["physicalNumeric"],
        evaluationStructureKeys: ["alternativeCriteriaMatrix"], supportsMixed: true,
        numericConstraints: { finite: true, sign: "modelValidation" }, missingDataPolicy: "reject",
        constantPolicy: "modelValidation", tiePolicy: "modelValidation", executionEnabled: false,
      },
    });
    const { publicationId, geometryIds, publication } = syntheticPublication(owner);
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("GIS_INTEGRATION_ENABLED", "true");
    vi.stubEnv("GIS_SERVICE_URL", "http://gis-backend:7200");
    vi.stubEnv("GIS_SERVICE_TOKEN", "a".repeat(64));
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(publication))));
    const issueInfo = buildCreateIssueInfo({
      inputContractVersion: 2, selectedModelId: model._id, addedExperts: [expert.email],
      expressionDomainConfig: null,
      alternatives: geometryIds.map((geometryId, i) => ({ id: `a${i}`, name: `Area ${i}`,
        gisSource: { provider: "cretevalley-gis", publicationId, geometryId } })),
      criteria: [{ id: "area", name: "Area", type: "benefit", evaluationMode: "objective", children: [],
        gisSource: { provider: "cretevalley-gis", publicationId, criterionId: "geometry-area-ha" } }],
    });
    issueInfo.expressionDomainConfig = null;
    await expect(prepareIssueCreation({ issueInfo, ownerUserId: owner._id }))
      .rejects.toMatchObject({ code: "DECISION_INPUT_CONTRACT_DISABLED" });
    await expect(prepareIssueCreation({ issueInfo, ownerUserId: owner._id, allowExperimentalDecisionInput: true }))
      .rejects.toMatchObject({ code: "OBJECTIVE_CRITERIA_BLOCKED" });
    expect(await Issue.countDocuments()).toBe(0);
    expect(await Criterion.countDocuments()).toBe(0);
    expect(await IssueExpressionDomain.countDocuments()).toBe(0);
  });
});
