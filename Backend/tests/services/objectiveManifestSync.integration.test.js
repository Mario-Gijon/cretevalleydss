import { beforeEach, describe, expect, it, vi } from "vitest";

import { IssueModel } from "../../models/IssueModels.js";
import { Issue } from "../../models/Issues.js";
import { fetchModelManifest } from "../../services/modelApi/modelManifestClient.js";
import { MANIFEST_SYNC_SOURCE } from "../../services/modelApi/modelManifest.mapper.js";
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

  it("persists empty manifest objects and leaves protected models unchanged on repeat", async () => {
    const historical = await IssueModel.create({
      name: "Historical", apiModelKey: "historical", modelKind: "issue",
      apiEndpoint: { method: "POST", path: "/historical" },
      evaluationStructureKey: "alternativeCriteriaMatrix", isMultiCriteria: true,
      manifestSync: { source: MANIFEST_SYNC_SOURCE, isStale: false },
    });
    await Issue.collection.insertOne({ model: historical._id });
    const candidate = {
      ...manifestModel("candidate"),
      request: { example: { modelParameters: {} } },
      response: { example: { data: { rawOutput: { diagnostics: { changes: {} } } } } },
      parameters: [{
        key: "aggregation", label: "Aggregation", required: false,
        parameterStructureKey: "twoTupleAggregation",
        default: { method: "weighted_average", options: {} },
      }],
    };
    fetchModelManifest.mockResolvedValue({ models: [candidate] });
    await syncModelManifestToIssueModels();
    const snapshot = await IssueModel.collection.find().sort({ apiModelKey: 1 }).toArray();
    const stored = snapshot.find((model) => model.apiModelKey === "candidate");
    expect(stored.request).toEqual(candidate.request);
    expect(stored.response).toEqual(candidate.response);
    expect(stored.parameters[0].default).toEqual(candidate.parameters[0].default);

    const repeated = await syncModelManifestToIssueModels();
    expect(repeated.updated).toHaveLength(0);
    expect(repeated.blockedDeletions).toHaveLength(1);
    expect(await IssueModel.collection.find().sort({ apiModelKey: 1 }).toArray()).toEqual(snapshot);
  });
});
