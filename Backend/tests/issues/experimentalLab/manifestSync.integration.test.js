import { describe, expect, it, vi } from "vitest";
import { IssueModel } from "../../../models/IssueModels.js";
import { mapIssueModelCatalogItem } from "../../../modules/admin/modelCatalog/modelCatalog.js";
import { fetchModelManifest } from "../../../services/modelApi/modelManifestClient.js";
import { syncModelManifestToIssueModels } from "../../../services/modelApi/modelManifestSync.js";
import { setupMongoDbTestHooks } from "../../setup/database.js";

vi.mock("../../../services/modelApi/modelManifestClient.js", () => ({ fetchModelManifest: vi.fn() }));
setupMongoDbTestHooks();

const capability = { version: 1, contract: "topsisNumericWeightsV1" };
const manifest = {
  apiModelKey: "candidate", displayName: "Candidate", apiEndpoint: { method: "POST", path: "/solve" },
  modelKind: "issue", evaluationStructureKey: "alternativeCriteriaMatrix",
  implementationStatus: "ready", publicUsable: true, isMultiCriteria: true,
  usesCriteriaWeights: true, usesExpertWeights: false, usesFuzzyCriteriaWeights: false,
  usesCriterionTypes: true, supportsConsensusSimulation: false, requiresHomogeneousExpressionDomains: false,
};

describe("experimental capability synchronization", () => {
  it("synchronizes and removes declared capabilities in the catalog", async () => {
    fetchModelManifest.mockResolvedValue({ models: [{ ...manifest, experimentalLabCapability: capability }] });
    await syncModelManifestToIssueModels();
    const stored = await IssueModel.findOne({ apiModelKey: "candidate" }).lean();
    expect(mapIssueModelCatalogItem(stored).experimentalLabCapability).toEqual(capability);
    fetchModelManifest.mockResolvedValue({ models: [manifest] });
    await syncModelManifestToIssueModels();
    expect((await IssueModel.findOne({ apiModelKey: "candidate" }).lean()).experimentalLabCapability).toBeNull();
  });
});
