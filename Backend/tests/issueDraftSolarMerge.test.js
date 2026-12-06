import { describe, expect, it } from "vitest";
import { mergePreparedGisSelection } from "../modules/issueDrafts/generate.js";

const solarId = "solar-irradiation-mean-pvgis6-sarah3-horizontal-2014-2024";
const productId = "pvgis6.annual_irradiation.sarah3.horizontal.2014-2024";
const projectA = "a3000000-0000-0000-0000-000000000001";
const projectB = "b3000000-0000-0000-0000-000000000001";
const geometryA = "a4000000-0000-0000-0000-000000000001";
const geometryB = "b4000000-0000-0000-0000-000000000001";
const publicationA = "a5000000-0000-0000-0000-000000000001";
const publicationA2 = "a5000000-0000-0000-0000-000000000002";
const publicationB = "b5000000-0000-0000-0000-000000000001";
const sha = (digit) => digit.repeat(64);
const definition = {
  id: solarId, name: "Annual irradiation", description: "Solar fixture", category: "solar",
  unit: "kWh/m²/year", definition_version: "1.0.0",
  method: "solar-zonal-area-weighted-native-cell-intersection-mean/1.0.0", product_id: productId,
};
const wizard = {
  alternatives: [{ id: "manual-alt", name: "Manual alternative", description: "Keep me" }],
  criteria: [{ id: "manual-criterion", name: "Manual criterion", type: "cost", children: [] }],
  selectedModel: { apiModelKey: "topsis", isMultiCriteria: true },
};

function reference(projectId, geometryId) {
  return { projectId, geometryId, version: sha("9") };
}

function solarPublication(id, projectId, geometryIds, compatibilitySha = sha("2")) {
  const alternatives = geometryIds.map((geometryId, index) => ({
    geometryId, name: `Solar parcel ${index + 1}`, geometryType: "Polygon", geometryRevision: 1,
    geometryFingerprint: sha(index ? "4" : "3"),
  }));
  return {
    id, projectId, projectName: projectId === projectA ? "Project A" : "Project B",
    publicationSchemaVersion: "objective-comparison-publication-1.2",
    criteria: [definition],
    alternatives,
    solarCompatibility: { [solarId]: { state: "compatible", evaluation_eligible: true, compatibility_sha256: compatibilitySha } },
    solarCellSources: alternatives.map((alternative) => ({
      criterionId: solarId, geometryId: alternative.geometryId, publicationId: id,
      preparationFingerprint: sha("1"), snapshotId: `${id.slice(0, 8)}-0000-0000-0000-000000000099`,
      projectId, geometryRevision: 1,
      geometryFingerprintFormat: "sha256-postgis-ewkb-v1", geometryFingerprint: alternative.geometryFingerprint,
      solarGeometryFingerprintFormat: "sha256-solar-canonical-geojson-binary64-v1", solarGeometryFingerprint: sha("5"),
      executionFingerprint: sha("6"), contentFingerprint: sha("7"), compatibilitySha256: compatibilitySha,
      productId,
    })),
  };
}

const sourceFor = (wizardState, geometryId) => wizardState.alternatives.find((item) => item.gisSource?.geometryId === geometryId)?.gisSource;
const criterionSource = (wizardState) => wizardState.criteria.find((item) => item.gisSource?.criterionId === solarId)?.gisSource;

describe("solar sources across append and replace", () => {
  it("keeps exact sources for retained cells and adds one for a new compatible alternative", () => {
    const firstSelection = { step: 2, alternatives: [reference(projectA, geometryA)], criteria: [solarId] };
    const first = solarPublication(publicationA, projectA, [geometryA]);
    const initial = mergePreparedGisSelection(wizard, firstSelection, [first], "append");
    const combinedSelection = {
      step: 2, alternatives: [reference(projectA, geometryA), reference(projectB, geometryB)], criteria: [solarId],
    };
    const combined = mergePreparedGisSelection(initial.wizard, combinedSelection, [
      solarPublication(publicationA2, projectA, [geometryA]),
      solarPublication(publicationB, projectB, [geometryB]),
    ], "append");
    expect(sourceFor(combined.wizard, geometryA).publicationId).toBe(publicationA);
    expect(sourceFor(combined.wizard, geometryB).publicationId).toBe(publicationB);
    expect(criterionSource(combined.wizard).cellSources.map(({ geometryId, publicationId }) => ({ geometryId, publicationId })))
      .toEqual([{ geometryId: geometryA, publicationId: publicationA }, { geometryId: geometryB, publicationId: publicationB }]);
    expect(combined.wizard.alternatives[0]).toEqual(wizard.alternatives[0]);
    expect(combined.wizard.criteria[0]).toEqual(wizard.criteria[0]);
  });

  it.each([
    ["algorithm version", sha("b")],
    ["raster identity", sha("c")],
  ])("rejects appending a new cell with an incompatible %s signature", (_label, signature) => {
    const initial = mergePreparedGisSelection(wizard,
      { step: 2, alternatives: [reference(projectA, geometryA)], criteria: [solarId] },
      [solarPublication(publicationA, projectA, [geometryA])], "append");
    expect(() => mergePreparedGisSelection(initial.wizard,
      { step: 2, alternatives: [reference(projectA, geometryA), reference(projectB, geometryB)], criteria: [solarId] },
      [
        solarPublication(publicationA2, projectA, [geometryA], signature),
        solarPublication(publicationB, projectB, [geometryB], signature),
      ], "append"))
      .toThrow("incompatible solar products or raster identities");
  });

  it("uses the new source only after an explicit replace and preserves manual wizard entries", () => {
    const initial = mergePreparedGisSelection(wizard,
      { step: 2, alternatives: [reference(projectA, geometryA)], criteria: [solarId] },
      [solarPublication(publicationA, projectA, [geometryA])], "append");
    const replaced = mergePreparedGisSelection(initial.wizard,
      { step: 2, alternatives: [reference(projectA, geometryA)], criteria: [solarId] },
      [solarPublication(publicationA2, projectA, [geometryA], sha("b"))], "replace");
    expect(sourceFor(replaced.wizard, geometryA).publicationId).toBe(publicationA2);
    expect(criterionSource(replaced.wizard).cellSources[0].publicationId).toBe(publicationA2);
    expect(replaced.wizard.alternatives[0]).toEqual(wizard.alternatives[0]);
    expect(replaced.wizard.criteria[0]).toEqual(wizard.criteria[0]);
  });

  it("rejects ambiguous duplicate source references instead of selecting the first", () => {
    const publication = solarPublication(publicationA, projectA, [geometryA]);
    publication.solarCellSources.push({ ...publication.solarCellSources[0], snapshotId: "a6000000-0000-0000-0000-000000000001" });
    expect(() => mergePreparedGisSelection(wizard,
      { step: 2, alternatives: [reference(projectA, geometryA)], criteria: [solarId] },
      [publication], "append")).toThrow("ambiguous solar cell references");
  });
});
