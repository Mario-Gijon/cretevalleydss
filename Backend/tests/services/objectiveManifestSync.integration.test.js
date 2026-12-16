import { beforeEach, describe, expect, it, vi } from "vitest";

import { IssueModel } from "../../models/IssueModels.js";
import { fetchModelManifest } from "../../services/modelApi/modelManifestClient.js";
import { syncModelManifestToIssueModels } from "../../services/modelApi/modelManifestSync.js";
import { setupMongoDbTestHooks } from "../setup/database.js";

vi.mock("../../services/modelApi/modelManifestClient.js", () => ({ fetchModelManifest: vi.fn() }));
setupMongoDbTestHooks();

const capability = {
  version: 1, inputContractVersions: [2], representations: ["physicalNumeric"],
  evaluationStructureKeys: ["alternativeCriteriaMatrix"], supportsMixed: true,
  numericConstraints: { finite: true, sign: "modelValidation" }, missingDataPolicy: "reject",
  constantPolicy: "modelValidation", tiePolicy: "modelValidation", executionEnabled: false,
};
const manifestModel = (apiModelKey, objectiveValueCapabilities) => ({
  apiModelKey, displayName: apiModelKey, apiEndpoint: { method: "POST", path: "/solve" },
  modelKind: "issue", evaluationStructureKey: "alternativeCriteriaMatrix",
  implementationStatus: "ready", publicUsable: true, isMultiCriteria: true,
  usesCriteriaWeights: false, usesExpertWeights: false, usesFuzzyCriteriaWeights: false,
  usesCriterionTypes: false, supportsConsensusSimulation: false, requiresHomogeneousExpressionDomains: false,
  ...(objectiveValueCapabilities ? { objectiveValueCapabilities } : {}),
});

describe("objective capabilities in isolated catalog synchronization", () => {
  beforeEach(() => {
    fetchModelManifest.mockReset();
  });

  it("creates and updates explicit capabilities while keeping legacy models disabled", async () => {
    const legacy = manifestModel("legacy");
    fetchModelManifest.mockResolvedValue({ models: [manifestModel("candidate", capability), legacy] });
    await syncModelManifestToIssueModels();
    expect((await IssueModel.findOne({ apiModelKey: "candidate" }).lean()).objectiveValueCapabilities).toEqual(capability);
    expect((await IssueModel.findOne({ apiModelKey: "legacy" }).lean()).objectiveValueCapabilities).toBeNull();

    const updated = { ...capability, supportsMixed: false };
    fetchModelManifest.mockResolvedValue({ models: [manifestModel("candidate", updated), legacy] });
    const result = await syncModelManifestToIssueModels();
    expect(result.updated).toHaveLength(1);
    expect((await IssueModel.findOne({ apiModelKey: "candidate" }).lean()).objectiveValueCapabilities).toEqual(updated);
    expect((await IssueModel.findOne({ apiModelKey: "legacy" }).lean()).objectiveValueCapabilities).toBeNull();

    const snapshot = await IssueModel.find().sort({ apiModelKey: 1 }).lean();
    const repeated = await syncModelManifestToIssueModels();
    expect(repeated.unchanged).toHaveLength(2);
    expect(repeated.created).toHaveLength(0);
    expect(repeated.updated).toHaveLength(0);
    expect(repeated.deleted).toHaveLength(0);
    expect(await IssueModel.find().sort({ apiModelKey: 1 }).lean()).toEqual(snapshot);
  });
});
