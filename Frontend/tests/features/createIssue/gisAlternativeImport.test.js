import { describe, expect, it } from "vitest";
import { validateGisAlternativeImportNames } from "../../../src/features/createIssue/logic/gisAlternativeImport";
import { normalizeCreateIssueAlternatives } from "../../../src/features/createIssue/logic/createIssueAlternativeIds";
import { persistStoredCreateIssueData, readStoredCreateIssueData } from "../../../src/features/createIssue/logic/createIssueDraftState";

const geometryId = "a27e810d-4fe5-4ad9-9348-9067f680f4f3";
const publicationId = "c7a39d4d-0f09-4e87-aac2-a67a1fd84625";
const draftId = "b9b09a8c-c64f-4ec4-b179-2e605c87dc30";

describe("GIS alternatives in the Create Issue draft", () => {
  it("flags duplicate names without truncating them", () => {
    const items = [
      { geometryId, name: "North ridge" },
      { geometryId: "a7ea8bd9-4c0e-43d5-94e5-963c82a83519", name: "North ridge" },
      { geometryId: "b4a8e67a-0649-48b7-8499-8d7de1eaf6af", name: "x".repeat(61) },
    ];
    const selectedGeometryIds = items.map((item) => item.geometryId);
    expect(validateGisAlternativeImportNames({
      alternatives: items,
      selectedGeometryIds,
      names: {},
      existingAlternatives: [{ id: "manual-1", name: "North ridge", description: "" }],
    })).toMatchObject({
      [geometryId]: "This name already exists. Choose another name.",
      "a7ea8bd9-4c0e-43d5-94e5-963c82a83519": "This name already exists. Choose another name.",
      "b4a8e67a-0649-48b7-8499-8d7de1eaf6af": "Names can contain at most 60 characters.",
    });
  });

  it("uses the same whitespace normalization as DSS issue creation", () => {
    const firstId = geometryId;
    const secondId = "a7ea8bd9-4c0e-43d5-94e5-963c82a83519";
    expect(validateGisAlternativeImportNames({
      alternatives: [{ geometryId: firstId, name: "North ridge" }, { geometryId: secondId, name: "North  ridge" }],
      selectedGeometryIds: [firstId, secondId],
      names: {},
      existingAlternatives: [],
    })).toMatchObject({
      [secondId]: "This name already exists. Choose another name.",
    });
  });

  it("restores the GIS source mapping and stable draft context after reload", () => {
    const alternative = {
      id: "d1e08e87-42a5-469d-8dc8-90d9ab30f5ec",
      name: "Jaén North",
      description: "",
      gisSource: {
        provider: "cretevalley-gis",
        publicationId,
        geometryId,
        originalName: "Jaén Area",
        criterionValues: [{ criterionId: "mean-elevation", value: 823.5, unit: "m", status: "available" }],
      },
    };
    persistStoredCreateIssueData("gis-draft-test", {
      draftVersion: 1,
      gisDraftContextId: draftId,
      selectedModel: null,
      alternatives: [alternative],
    });

    const restored = readStoredCreateIssueData("gis-draft-test");
    const [normalized] = normalizeCreateIssueAlternatives(restored.alternatives);
    expect(restored.gisDraftContextId).toBe(draftId);
    expect(normalized).toEqual(alternative);
    localStorage.removeItem("gis-draft-test");
  });
});
