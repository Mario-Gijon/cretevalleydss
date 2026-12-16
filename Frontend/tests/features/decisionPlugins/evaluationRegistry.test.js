import { describe, expect, it } from "vitest";

import {
  EVALUATION_STAGES,
  EVALUATION_STRUCTURE_REGISTRY,
  getDefaultEvaluationStructureEntryForStage,
  getEvaluationStructureEntry,
  getEvaluationStructureDisplayLabel,
  getEvaluationStructureEntryForStage,
} from "../../../src/features/decisionPlugins/evaluations";
import {
  buildEvaluationStructureRegistry,
  getEvaluationStructureEntryFromRegistry,
} from "../../../src/features/decisionPlugins/evaluations/evaluationStructureRegistry.js";

describe("evaluation Decision Plugin public registry", () => {
  const View = () => null;
  const buildModules = (entries) =>
    Object.fromEntries(
      entries.map(({ folderName, structure }) => [
        `./structures/${folderName}/index.js`,
        { structure },
      ])
    );

  it("exposes every discovered structure through the public stage-aware resolver", () => {
    const registeredEntries = Object.entries(EVALUATION_STRUCTURE_REGISTRY);
    const supportedStages = new Set(Object.values(EVALUATION_STAGES));

    expect(Object.isFrozen(EVALUATION_STRUCTURE_REGISTRY)).toBe(true);
    expect(registeredEntries.length).toBeGreaterThan(0);

    registeredEntries.forEach(([key, entry]) => {
      expect(entry.key).toBe(key);
      expect(supportedStages.has(entry.stage)).toBe(true);
      expect(entry.View).toBeTruthy();
      if (Object.hasOwn(entry, "buildInitialEvaluation")) {
        expect(entry.buildInitialEvaluation).toBeTypeOf("function");
      }
      expect(getEvaluationStructureEntry(key)).toBe(entry);
      expect(
        getEvaluationStructureEntryForStage({
          structureKey: key,
          stage: entry.stage,
        })
      ).toBe(entry);
    });
  });

  it("exposes creator initialization for weighting structures that support it", () => {
    expect(
      EVALUATION_STRUCTURE_REGISTRY.bestWorstCriteria.buildInitialEvaluation
    ).toBeTypeOf("function");
    expect(EVALUATION_STRUCTURE_REGISTRY.criteriaPairwise.buildInitialEvaluation).toBeTypeOf("function");
    expect(EVALUATION_STRUCTURE_REGISTRY.criteriaPairwiseAHP.CreatorResultDetails).toBeTypeOf("function");
    expect(
      EVALUATION_STRUCTURE_REGISTRY.manualCriteriaWeights
    ).not.toHaveProperty("buildInitialEvaluation");
    expect(
      EVALUATION_STRUCTURE_REGISTRY.alternativeCriteriaMatrix
    ).not.toHaveProperty("buildInitialEvaluation");
    expect(
      EVALUATION_STRUCTURE_REGISTRY.alternativePairwiseByCriterion
    ).not.toHaveProperty("buildInitialEvaluation");
  });

  it("rejects invalid optional creator-result components", () => {
    expect(() => buildEvaluationStructureRegistry(buildModules([{
      folderName: "invalidDetails",
      structure: { key: "invalidDetails", stage: "criteriaWeighting", View, CreatorResultDetails: true },
    }]))).toThrow("CreatorResultDetails must be a React component");
  });

  it("resolves registered display labels and the default criteria-weighting structure", () => {
    expect(getEvaluationStructureDisplayLabel("manualCriteriaWeights")).toBe(
      "Manual criteria weights"
    );
    expect(getEvaluationStructureDisplayLabel("bestWorstCriteria")).toBe("BWM");
    expect(getEvaluationStructureDisplayLabel("unknownStructure")).toBe(
      "unknownStructure"
    );
    expect(getEvaluationStructureDisplayLabel()).toBe("—");
    expect(
      getDefaultEvaluationStructureEntryForStage(
        EVALUATION_STAGES.CRITERIA_WEIGHTING
      )
    ).toBe(EVALUATION_STRUCTURE_REGISTRY.manualCriteriaWeights);
  });

  it("rejects unknown structures and stage mismatches at the registry boundary", () => {
    const entry = Object.values(EVALUATION_STRUCTURE_REGISTRY)[0];
    const otherStage = Object.values(EVALUATION_STAGES).find(
      (stage) => stage !== entry.stage
    );

    expect(getEvaluationStructureEntry("future-unregistered-structure")).toBeNull();
    expect(
      getEvaluationStructureEntryForStage({
        structureKey: "future-unregistered-structure",
        stage: entry.stage,
      })
    ).toBeNull();
    expect(
      getEvaluationStructureEntryForStage({
        structureKey: entry.key,
        stage: otherStage,
      })
    ).toBeNull();
  });

  it("registers legacy and ready structures but omits scaffolds", () => {
    const registry = buildEvaluationStructureRegistry(
      buildModules([
        {
          folderName: "legacy",
          structure: { key: "legacy", stage: "alternativeEvaluation", View },
        },
        {
          folderName: "ready",
          structure: {
            key: "ready",
            stage: "alternativeEvaluation",
            implementationStatus: "ready",
            View,
          },
        },
        {
          folderName: "scaffold",
          structure: {
            key: "scaffold",
            stage: "alternativeEvaluation",
            implementationStatus: "scaffold",
            View,
          },
        },
      ])
    );

    expect(registry.legacy).toBeDefined();
    expect(registry.ready).toBeDefined();
    expect(registry.scaffold).toBeUndefined();
    expect(getEvaluationStructureEntryFromRegistry(registry, "scaffold")).toBeNull();
  });

  it("rejects unknown statuses, malformed scaffolds, and folder-name mismatches", () => {
    expect(() =>
      buildEvaluationStructureRegistry(
        buildModules([
          {
            folderName: "invalid",
            structure: {
              key: "invalid",
              stage: "alternativeEvaluation",
              implementationStatus: "development",
              View,
            },
          },
        ])
      )
    ).toThrow('implementationStatus must be "ready" or "scaffold" when provided');

    expect(() =>
      buildEvaluationStructureRegistry(
        buildModules([
          {
            folderName: "malformedScaffold",
            structure: {
              key: "malformedScaffold",
              implementationStatus: "scaffold",
              View,
            },
          },
        ])
      )
    ).toThrow("must export exactly one valid evaluation structure");

    expect(() =>
      buildEvaluationStructureRegistry(
        buildModules([
          {
            folderName: "scaffoldFolder",
            structure: {
              key: "wrongKey",
              stage: "alternativeEvaluation",
              implementationStatus: "scaffold",
              View,
            },
          },
        ])
      )
    ).toThrow("must match folder name");

    expect(() =>
      buildEvaluationStructureRegistry(
        buildModules([
          {
            folderName: "folderName",
            structure: {
              key: "differentKey",
              stage: "alternativeEvaluation",
              implementationStatus: "ready",
              View,
            },
          },
        ])
      )
    ).toThrow("must match folder name");
  });

  it("rejects malformed structure metadata and duplicate stage defaults", () => {
    expect(() =>
      buildEvaluationStructureRegistry(
        buildModules([
          {
            folderName: "invalidLabel",
            structure: {
              key: "invalidLabel",
              stage: "alternativeEvaluation",
              displayLabel: "",
              View,
            },
          },
        ])
      )
    ).toThrow("displayLabel must be a non-empty string");

    expect(() =>
      buildEvaluationStructureRegistry(
        buildModules([
          {
            folderName: "firstDefault",
            structure: {
              key: "firstDefault",
              stage: "alternativeEvaluation",
              defaultForStage: true,
              View,
            },
          },
          {
            folderName: "secondDefault",
            structure: {
              key: "secondDefault",
              stage: "alternativeEvaluation",
              defaultForStage: true,
              View,
            },
          },
        ])
      )
    ).toThrow("duplicate default evaluation structure");
  });
});
