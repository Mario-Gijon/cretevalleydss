import { describe, expect, it } from "vitest";
import { mergePreparedGisSelection } from "../modules/issueDrafts/generate.js";

const projectA = "a0000000-0000-0000-0000-000000000001";
const projectB = "b0000000-0000-0000-0000-000000000002";
const geometryA = "a1000000-0000-0000-0000-000000000001";
const geometryB = "b1000000-0000-0000-0000-000000000002";
const publicationA = "a2000000-0000-0000-0000-000000000001";
const publicationB = "b2000000-0000-0000-0000-000000000002";
const criterion = { id: "geometry-area-ha", name: "Surface", unit: "ha", definition_version: "1.0", method: "calculated" };
const publications = [
  { id: publicationA, projectId: projectA, projectName: "Project A", alternatives: [{ geometryId: geometryA, name: "Parcel" }], criteria: [criterion] },
  { id: publicationB, projectId: projectB, projectName: "Project B", alternatives: [{ geometryId: geometryB, name: "Parcel" }], criteria: [criterion] },
];
const selection = {
  step: 2,
  criteria: [criterion.id],
  alternatives: [{ projectId: projectB, geometryId: geometryB }, { projectId: projectA, geometryId: geometryA }],
};
const wizard = {
  alternatives: [{ id: "manual", name: "Parcel" }],
  criteria: [{ id: "manual-criterion", name: "Manual", type: "cost", children: [] }],
  addedExperts: ["fixture@example.invalid"],
  selectedModel: { apiModelKey: "topsis", isMultiCriteria: true },
};

describe("apply published GIS sources to an Issue draft", () => {
  it("preserves manual entries and the model, with stable order and a flat cross-project criterion", () => {
    const { wizard: result, gis } = mergePreparedGisSelection(wizard, selection, publications, "append");
    expect(result.alternatives.map(({ name }) => name)).toEqual(["Parcel", "Parcel (Project B)", "Parcel (Project A)"]);
    expect(result.criteria).toHaveLength(2);
    expect(result.criteria[1].children).toEqual([]);
    expect(result.criteria[1].gisSource.publicationIds).toEqual([publicationA, publicationB]);
    expect(result.selectedModel).toEqual(wizard.selectedModel);
    expect(result.addedExperts).toEqual(wizard.addedExperts);
    expect(gis.alternatives[0].publicationId).toBe(publicationB);
  });

  it("does not duplicate repeated sources and replaces only managed entries", () => {
    const initial = mergePreparedGisSelection(wizard, selection, publications, "append");
    const repeated = mergePreparedGisSelection(initial.wizard, selection, publications, "append");
    expect(repeated.wizard.alternatives).toEqual(initial.wizard.alternatives);
    expect(repeated.wizard.criteria).toEqual(initial.wizard.criteria);
    const chosen = { ...selection, alternatives: selection.alternatives.slice(0, 1) };
    const replacement = mergePreparedGisSelection(initial.wizard, chosen, [publications[1]], "replace");
    expect(replacement.wizard.alternatives.map(({ id }) => id)).toEqual(["manual", `gis-alt:${geometryB}`]);
    expect(replacement.wizard.criteria[0]).toEqual(wizard.criteria[0]);
    expect(replacement.wizard.criteria[1].gisSource.publicationIds).toEqual([publicationB]);
  });

  it("honors the chosen model when it allows only one criterion", () => {
    expect(() => mergePreparedGisSelection({ ...wizard, selectedModel: { isMultiCriteria: false } }, selection, publications, "append"))
      .toThrow("supports one criterion");
  });
});
