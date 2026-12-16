import { afterEach, describe, expect, it, vi } from "vitest";
import { mergePreparedGisSelection } from "../modules/issueDrafts/generate.js";
import { resolveGisIssueSourcesOrThrow } from "../modules/gisIntegration/resolveGisIssueSources.js";

const projectA = "a0000000-0000-0000-0000-000000000001";
const projectB = "b0000000-0000-0000-0000-000000000002";
const geometryA = "a1000000-0000-0000-0000-000000000001";
const geometryB = "b1000000-0000-0000-0000-000000000002";
const publicationA = "a2000000-0000-0000-0000-000000000001";
const publicationB = "b2000000-0000-0000-0000-000000000002";
const publicationA2 = "a2000000-0000-0000-0000-000000000003";
const publicationB2 = "b2000000-0000-0000-0000-000000000004";
const geometryA2 = "a1000000-0000-0000-0000-000000000003";
const geometryA3 = "a1000000-0000-0000-0000-000000000004";
const geometryB2 = "b1000000-0000-0000-0000-000000000003";
const areaCriterion = { id: "geometry-area-ha", name: "Surface", category: "geometry", unit: "ha", definition_version: "1.0", method: "calculated" };
const elevationCriterion = { id: "elevation-mean-m", name: "Mean elevation", category: "elevation", unit: "m", definition_version: "1.0", method: "analysis" };
const publications = [
  { id: publicationA, projectId: projectA, projectName: "Project A", alternatives: [{ geometryId: geometryA, name: "Parcel", geometryRevision: 1, geometryFingerprint: "a".repeat(64) }], criteria: [areaCriterion] },
  { id: publicationB, projectId: projectB, projectName: "Project B", alternatives: [{ geometryId: geometryB, name: "Parcel", geometryRevision: 1, geometryFingerprint: "b".repeat(64) }], criteria: [areaCriterion] },
];
const selection = {
  step: 2,
  criteria: [areaCriterion.id],
  alternatives: [{ projectId: projectB, geometryId: geometryB }, { projectId: projectA, geometryId: geometryA }],
};
const wizard = {
  alternatives: [{ id: "manual", name: "Parcel" }],
  criteria: [{ id: "manual-criterion", name: "Manual", type: "cost", children: [] }],
  addedExperts: ["fixture@example.invalid"],
  selectedModel: { apiModelKey: "topsis", isMultiCriteria: true },
};
const multiProjectCriteriaSelection = {
  ...selection,
  criteria: [areaCriterion.id, elevationCriterion.id],
  alternatives: [ref(projectA, geometryA), ref(projectA, geometryA2), ref(projectB, geometryB)],
};
const multiProjectCriteriaPublications = publications.map((publication) => ({
  ...publication,
  alternatives: publication.projectId === projectA
    ? [...publication.alternatives, { geometryId: geometryA2, name: "Parcel", geometryRevision: 1, geometryFingerprint: "a".repeat(64) }]
    : publication.alternatives,
  criteria: [areaCriterion, elevationCriterion],
}));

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

  it("keeps versioned GIS modes when importing or refreshing a draft", () => {
    const versioned = { ...wizard, inputContractVersion: 2, selectedModel: {
      ...wizard.selectedModel, evaluationStructureKey: "alternativeCriteriaMatrix",
      objectiveValueCapabilities: { executionEnabled: true, inputContractVersions: [2],
        evaluationStructureKeys: ["alternativeCriteriaMatrix"] },
    } };
    const first = mergePreparedGisSelection(versioned, selection, publications, "append");
    const gis = first.wizard.criteria.find((item) => item.gisSource?.criterionId === areaCriterion.id);
    expect(gis.evaluationMode).toBe("objective");
    expect(gis).not.toHaveProperty("gisEvaluationMode");
    const changed = { ...first.wizard, criteria: first.wizard.criteria.map((item) =>
      item.id === gis.id ? { ...item, evaluationMode: "expert" } : item) };
    const refreshed = mergePreparedGisSelection(changed, selection, publications, "append");
    expect(refreshed.wizard.criteria.find((item) => item.id === gis.id)).toMatchObject({ evaluationMode: "expert" });
    expect(refreshed.wizard.criteria.find((item) => item.id === gis.id)).not.toHaveProperty("gisEvaluationMode");
    const incompatible = mergePreparedGisSelection({ ...versioned, selectedModel: wizard.selectedModel }, selection, publications, "append");
    expect(incompatible.wizard.criteria.find((item) => item.gisSource?.criterionId === areaCriterion.id).evaluationMode).toBe("expert");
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

  it("keeps a GIS criterion and its evaluation mode when it gains manual children", () => {
    const initial = mergePreparedGisSelection(wizard, selection, publications, "append");
    const gisCriterion = initial.wizard.criteria.find((item) => item.gisSource?.criterionId === areaCriterion.id);
    expect(gisCriterion.gisEvaluationMode).toBe("objective");
    const parentedWizard = {
      ...initial.wizard,
      criteria: initial.wizard.criteria.map((item) => item.id === gisCriterion.id
        ? { ...item, gisEvaluationMode: "expert", children: [{ id: "manual-child", name: "Local note", type: "benefit", children: [] }] }
        : item),
    };

    const repeated = mergePreparedGisSelection(parentedWizard, selection, publications, "append");
    const sourceNodes = repeated.wizard.criteria.flatMap((item) => [
      ...(item.gisSource?.criterionId === areaCriterion.id ? [item] : []),
      ...(item.children ?? []).filter((child) => child.gisSource?.criterionId === areaCriterion.id),
    ]);
    expect(sourceNodes).toHaveLength(1);
    expect(sourceNodes[0]).toMatchObject({
      gisEvaluationMode: "expert",
      gisSource: { criterionId: areaCriterion.id },
      children: [{ id: "manual-child", name: "Local note" }],
    });

    const replaced = mergePreparedGisSelection(parentedWizard, selection, publications, "replace");
    const replacedNodes = replaced.wizard.criteria.flatMap((item) => [
      ...(item.gisSource?.criterionId === areaCriterion.id ? [item] : []),
      ...(item.children ?? []).filter((child) => child.gisSource?.criterionId === areaCriterion.id),
    ]);
    expect(replacedNodes).toHaveLength(1);
    expect(replacedNodes[0]).toMatchObject({ gisEvaluationMode: "expert", children: [{ id: "manual-child" }] });
  });

  it("honors the chosen model when it allows only one criterion", () => {
    expect(() => mergePreparedGisSelection({ ...wizard, selectedModel: { isMultiCriteria: false } }, selection, publications, "append"))
      .toThrow("supports one criterion");
  });

  it("keeps criteria flat for a model that does not use criterion weighting", () => {
    const result = mergePreparedGisSelection(wizard, multiProjectCriteriaSelection, multiProjectCriteriaPublications, "append");
    expect(result.wizard.criteria.slice(1).every((item) => item.children.length === 0)).toBe(true);
  });

  it("keeps TOPSIS criteria flat even when its model uses criterion weights", () => {
    const topsisWizard = {
      ...wizard,
      selectedModel: { apiModelKey: "topsis", isMultiCriteria: true, usesCriteriaWeights: true },
    };
    const result = mergePreparedGisSelection(topsisWizard, multiProjectCriteriaSelection, multiProjectCriteriaPublications, "append");
    expect(result.wizard.criteria.slice(1).every((item) => item.children.length === 0)).toBe(true);
  });

  it("groups GIS leaves by catalog category when the selected model supports criteria weighting", () => {
    const hierarchicalWizard = {
      ...wizard,
      alternatives: [],
      criteria: [],
      selectedModel: { apiModelKey: "weighted-ranking", isMultiCriteria: true, usesCriteriaWeights: true },
    };
    const result = mergePreparedGisSelection(hierarchicalWizard, multiProjectCriteriaSelection, multiProjectCriteriaPublications, "append");
    expect(result.wizard.criteria.map((item) => item.name)).toEqual(["Geometría", "Elevación"]);
    expect(result.wizard.criteria.map((item) => item.children.map((child) => child.gisSource.criterionId))).toEqual([
      [areaCriterion.id], [elevationCriterion.id],
    ]);
  });

  it("does not refresh old analysis values silently during append; replace explicitly selects the new snapshots", () => {
    const first = [
      makePublication(publicationA, projectA, "Project A", [geometryA], [areaCriterion], { [geometryA]: { [areaCriterion.id]: 1 } }),
      makePublication(publicationB, projectB, "Project B", [geometryB], [areaCriterion], { [geometryB]: { [areaCriterion.id]: 4 } }),
    ];
    const updated = [
      makePublication(publicationA2, projectA, "Project A", [geometryA], [areaCriterion], { [geometryA]: { [areaCriterion.id]: 101 } }),
      makePublication(publicationB2, projectB, "Project B", [geometryB], [areaCriterion], { [geometryB]: { [areaCriterion.id]: 104 } }),
    ];
    const initial = mergePreparedGisSelection(wizard, selection, first, "append");
    const appended = mergePreparedGisSelection(initial.wizard, selection, updated, "append");
    expect(appended.wizard.alternatives.find((item) => item.gisSource?.geometryId === geometryA))
      .toMatchObject({ gisSource: { publicationId: publicationA, publicationIds: [publicationA] } });
    expect(appended.wizard.criteria.find((item) => item.gisSource?.criterionId === areaCriterion.id)
      .gisSource.publicationIds).toEqual([publicationA, publicationB]);

    const replaced = mergePreparedGisSelection(initial.wizard, selection, updated, "replace");
    expect(replaced.wizard.alternatives.find((item) => item.gisSource?.geometryId === geometryA))
      .toMatchObject({ gisSource: { publicationId: publicationA2, publicationIds: [publicationA2] } });
  });

  it.each([geometryA, geometryB])("rejects appending criteria when geometry %s changed revision or fingerprint", (changedGeometryId) => {
    const first = [
      makePublication(publicationA, projectA, "Project A", [geometryA, geometryA2], [areaCriterion], {
        [geometryA]: { [areaCriterion.id]: 1 }, [geometryA2]: { [areaCriterion.id]: 2 },
      }),
      makePublication(publicationB, projectB, "Project B", [geometryB], [areaCriterion], { [geometryB]: { [areaCriterion.id]: 4 } }),
    ];
    const initialSelection = {
      step: 2,
      criteria: [areaCriterion.id],
      alternatives: [ref(projectA, geometryA), ref(projectA, geometryA2), ref(projectB, geometryB)],
    };
    const initial = mergePreparedGisSelection(wizard, initialSelection, first, "append");
    const changed = [
      makePublication(publicationA2, projectA, "Project A", [geometryA, geometryA2], [areaCriterion, elevationCriterion], {
        [geometryA]: { [areaCriterion.id]: 101, [elevationCriterion.id]: 1001 },
        [geometryA2]: { [areaCriterion.id]: 102, [elevationCriterion.id]: 1002 },
      }, { [changedGeometryId]: { revision: 2, fingerprint: "d".repeat(64) } }),
      makePublication(publicationB2, projectB, "Project B", [geometryB], [areaCriterion, elevationCriterion], {
        [geometryB]: { [areaCriterion.id]: 104, [elevationCriterion.id]: 2001 },
      }, { [changedGeometryId]: { revision: 2, fingerprint: "d".repeat(64) } }),
    ];
    const changedSelection = { ...initialSelection, criteria: [areaCriterion.id, elevationCriterion.id] };

    expect(() => mergePreparedGisSelection(initial.wizard, changedSelection, changed, "append"))
      .toThrow("Replace the GIS selection explicitly");
    const replaced = mergePreparedGisSelection(initial.wizard, changedSelection, changed, "replace");
    expect(replaced.wizard.alternatives.find((item) => item.gisSource?.geometryId === changedGeometryId)
      .gisSource).toMatchObject({ geometryRevision: 2 });
  });

  it("never resolves a criterion from a publication with a different geometry snapshot", async () => {
    const oldPublication = makePublication(publicationA, projectA, "Project A", [geometryA], [areaCriterion], {
      [geometryA]: { [areaCriterion.id]: 1 },
    });
    const changedPublication = makePublication(publicationA2, projectA, "Project A", [geometryA], [elevationCriterion], {
      [geometryA]: { [elevationCriterion.id]: 99 },
    }, { [geometryA]: { revision: 2, fingerprint: "d".repeat(64) } });
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("GIS_INTEGRATION_ENABLED", "true");
    vi.stubEnv("GIS_SERVICE_URL", "http://gis.test");
    vi.stubEnv("GIS_SERVICE_TOKEN", "a".repeat(64));
    vi.stubGlobal("fetch", vi.fn(async (url) => {
      const id = String(url).split("/").at(-1);
      const publication = new Map([[publicationA, oldPublication], [publicationA2, changedPublication]]).get(id);
      return new Response(JSON.stringify(publication), { status: 200 });
    }));

    const resolved = await resolveGisIssueSourcesOrThrow({
      ownerUserId: "a".repeat(24),
      input: {
        normalizedAlternatives: [{ draftId: "gis-alt", gisSource: {
          provider: "cretevalley-gis", publicationId: publicationA,
          publicationIds: [publicationA, publicationA2], geometryId: geometryA,
        } }],
        criteria: [{ id: "criterion-elevation", children: [], gisSource: {
          provider: "cretevalley-gis", publicationId: publicationA2,
          publicationIds: [publicationA2], criterionId: elevationCriterion.id,
        } }],
      },
    });

    expect(resolved.criteria[0].values[0]).toMatchObject({ value: null, status: "missing_source" });
  });

  it("reuses a manually imported GIS criterion and only adds the source needed for a new project geometry", () => {
    const manualCriterion = {
      id: "manual-gis-surface",
      name: "My surface criterion",
      description: "Kept as entered",
      type: "cost",
      children: [],
      gisSource: { provider: "cretevalley-gis", publicationId: publicationA, criterionId: areaCriterion.id },
    };
    const manualAlternative = {
      id: "manual-gis-parcel",
      name: "My parcel label",
      description: "Kept as entered",
      gisSource: {
        provider: "cretevalley-gis", publicationId: publicationA, geometryId: geometryA,
        geometryRevision: 1, geometryFingerprint: "a".repeat(64),
      },
    };
    const result = mergePreparedGisSelection({
      ...wizard,
      alternatives: [manualAlternative],
      criteria: [manualCriterion],
    }, selection, publications, "append");
    expect(result.wizard.criteria).toHaveLength(1);
    expect(result.wizard.criteria[0]).toMatchObject({
      id: manualCriterion.id,
      name: manualCriterion.name,
      description: manualCriterion.description,
      type: manualCriterion.type,
      gisSource: { publicationId: publicationA, publicationIds: [publicationA, publicationB] },
    });
    expect(result.wizard.alternatives[0]).toMatchObject({
      id: manualAlternative.id,
      name: manualAlternative.name,
      description: manualAlternative.description,
      gisSource: { publicationId: publicationA },
    });
  });

  it("keeps append references in snapshot order across same-project and cross-project geometries", async () => {
    const first = [
      makePublication(publicationA, projectA, "Project A", [geometryA, geometryA2], [areaCriterion], { [geometryA]: { [areaCriterion.id]: 1 }, [geometryA2]: { [areaCriterion.id]: 2 } }),
      makePublication(publicationB, projectB, "Project B", [geometryB], [areaCriterion], { [geometryB]: { [areaCriterion.id]: 4 } }),
    ];
    const initialSelection = {
      step: 2,
      criteria: [areaCriterion.id],
      alternatives: [ref(projectA, geometryA), ref(projectA, geometryA2), ref(projectB, geometryB)],
    };
    const initial = mergePreparedGisSelection(wizard, initialSelection, first, "append");
    const second = [
      makePublication(publicationA2, projectA, "Project A", [geometryA, geometryA2, geometryA3], [areaCriterion, elevationCriterion], {
        [geometryA]: { [areaCriterion.id]: 101, [elevationCriterion.id]: 1001 },
        [geometryA2]: { [areaCriterion.id]: 102, [elevationCriterion.id]: 1002 },
        [geometryA3]: { [areaCriterion.id]: 103, [elevationCriterion.id]: 1003 },
      }),
      makePublication(publicationB2, projectB, "Project B", [geometryB, geometryB2], [areaCriterion, elevationCriterion], {
        [geometryB]: { [areaCriterion.id]: 104, [elevationCriterion.id]: 2001 },
        [geometryB2]: { [areaCriterion.id]: 105, [elevationCriterion.id]: 2002 },
      }),
    ];
    const repeatedSelection = {
      step: 2,
      criteria: [areaCriterion.id, elevationCriterion.id],
      alternatives: [
        ref(projectA, geometryA), ref(projectA, geometryA2), ref(projectA, geometryA3),
        ref(projectB, geometryB), ref(projectB, geometryB2),
      ],
    };
    const appended = mergePreparedGisSelection(initial.wizard, repeatedSelection, second, "append");
    const sourceByGeometry = new Map(appended.wizard.alternatives.filter((item) => item.gisSource).map((item) => [item.gisSource.geometryId, item.gisSource]));
    expect(appended.wizard.alternatives).toHaveLength(6);
    expect(sourceByGeometry.get(geometryA)).toMatchObject({ publicationId: publicationA, publicationIds: [publicationA, publicationA2] });
    expect(sourceByGeometry.get(geometryB)).toMatchObject({ publicationId: publicationB, publicationIds: [publicationB, publicationB2] });
    expect(sourceByGeometry.get(geometryA3)).toMatchObject({ publicationId: publicationA2, publicationIds: [publicationA2] });
    expect(appended.wizard.criteria[1].gisSource).toMatchObject({ publicationId: publicationA, publicationIds: [publicationA, publicationB, publicationA2, publicationB2] });
    expect(appended.wizard.criteria[2].gisSource).toMatchObject({ publicationId: publicationA2, publicationIds: [publicationA2, publicationB2] });
    expect(appended.wizard.alternatives[0]).toEqual(wizard.alternatives[0]);
    expect(appended.wizard.criteria[0]).toEqual(wizard.criteria[0]);

    const publishedById = new Map(second.concat(first).map((publication) => [publication.id, publication]));
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("GIS_INTEGRATION_ENABLED", "true");
    vi.stubEnv("GIS_SERVICE_URL", "http://gis.test");
    vi.stubEnv("GIS_SERVICE_TOKEN", "a".repeat(64));
    vi.stubGlobal("fetch", vi.fn(async (url) => {
      const id = String(url).split("/").at(-1);
      return new Response(JSON.stringify(publishedById.get(id)), { status: 200 });
    }));
    const resolved = await resolveGisIssueSourcesOrThrow({
      ownerUserId: "a".repeat(24),
      input: {
        normalizedAlternatives: appended.wizard.alternatives.map((item) => ({
          draftId: item.id,
          ...(item.gisSource ? { gisSource: item.gisSource } : {}),
        })),
        criteria: appended.wizard.criteria,
      },
    });
    const area = resolved.criteria.find((item) => item.criterionId === areaCriterion.id);
    const elevation = resolved.criteria.find((item) => item.criterionId === elevationCriterion.id);
    expect(area.values.map((item) => item.value)).toEqual([null, 1, 2, 4, 103, 105]);
    expect(elevation.values.map((item) => item.value)).toEqual([null, 1001, 1002, 2001, 1003, 2002]);
    expect(area.values.slice(1).every((item) => item.status === "available")).toBe(true);
    expect(elevation.values.slice(1).every((item) => item.status === "available")).toBe(true);

    const replaced = mergePreparedGisSelection(appended.wizard, repeatedSelection, second, "replace");
    expect(replaced.wizard.alternatives[0]).toEqual(wizard.alternatives[0]);
    expect(replaced.wizard.criteria[0]).toEqual(wizard.criteria[0]);
    expect(replaced.wizard.alternatives.find((item) => item.gisSource?.geometryId === geometryA))
      .toMatchObject({ gisSource: { publicationId: publicationA2, publicationIds: [publicationA2] } });
    const replacedSources = await resolveGisIssueSourcesOrThrow({
      ownerUserId: "a".repeat(24),
      input: {
        normalizedAlternatives: replaced.wizard.alternatives.map((item) => ({
          draftId: item.id,
          ...(item.gisSource ? { gisSource: item.gisSource } : {}),
        })),
        criteria: replaced.wizard.criteria,
      },
    });
    expect(replacedSources.criteria.find((item) => item.criterionId === areaCriterion.id).values.map((item) => item.value))
      .toEqual([null, 101, 102, 103, 104, 105]);
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function ref(projectId, geometryId) {
  return { projectId, geometryId, version: "f".repeat(64) };
}

function makePublication(id, projectId, projectName, geometryIds, criteria, valuesByGeometry, snapshots = {}) {
  const alternatives = geometryIds.map((geometryId, index) => ({
    geometryId,
    name: `Parcel ${index + 1}`,
    geometryRevision: snapshots[geometryId]?.revision ?? 1,
    geometryFingerprint: snapshots[geometryId]?.fingerprint ?? "c".repeat(64),
  }));
  return {
    id,
    publication_schema_version: "objective-comparison-publication-1.1",
    projectId,
    projectName,
    criteria,
    alternatives,
    source: { kind: "issue_preparation", project_id: projectId },
    comparison: {
      alternatives: alternatives.map((item) => ({
        geometry_id: item.geometryId,
        name: item.name,
        geometry_type: "Polygon",
        geometry_revision: item.geometryRevision,
        geometry_fingerprint: item.geometryFingerprint,
        geometry_snapshot: { type: "Polygon", coordinates: [] },
        cells: criteria.map((criterion) => ({
          criterion_id: criterion.id,
          value: valuesByGeometry[item.geometryId]?.[criterion.id] ?? null,
          unit: criterion.unit,
          status: Number.isFinite(valuesByGeometry[item.geometryId]?.[criterion.id]) ? "available" : "insufficient_data",
        })),
      })),
    },
  };
}
