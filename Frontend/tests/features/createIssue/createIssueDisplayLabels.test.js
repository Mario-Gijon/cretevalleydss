import { describe, expect, it, vi } from "vitest";
vi.mock("../../../src/features/decisionPlugins/evaluations/registry", () => ({
  supportsGisObjectiveValues: (structureKey) => structureKey === "alternativeCriteriaMatrix",
}));
import {
  getCreateIssueCriterionDisplayName,
  getEffectiveGisEvaluationMode,
  supportsGisObjectiveAutomation,
} from "../../../src/features/createIssue/logic/createIssueDisplayLabels";

describe("Create Issue criterion display labels", () => {
  it.each([
    ["era5-horizontal", "ERA5", "horizontal", "Irradiación ERA5 horizontal"],
    ["era5-optimal", "ERA5", "optimal", "Irradiación ERA5 óptima"],
    ["sarah3-horizontal", "SARAH3", "horizontal", "Irradiación SARAH3 horizontal"],
    ["sarah3-optimal", "SARAH3", "optimal", "Irradiación SARAH3 óptima"],
  ])("uses a concise label for %s without changing its source name", (_key, source, plane, expected) => {
    const name = `Irradiación media anual · PVGIS 6 · ${source} · ${plane} · 2014-2024`;
    const criterion = {
      id: "stable-draft-id",
      name,
      gisSource: {
        provider: "cretevalley-gis",
        criterionId: `solar-irradiation-mean-pvgis6-${source.toLowerCase()}-${plane}-2014-2024`,
      },
    };

    expect(getCreateIssueCriterionDisplayName(criterion)).toBe(expected);
    expect(criterion.id).toBe("stable-draft-id");
    expect(criterion.name).toBe(name);
  });

  it("keeps manual and unknown GIS criterion names unchanged", () => {
    expect(getCreateIssueCriterionDisplayName({ name: "Manual criterion" })).toBe("Manual criterion");
    expect(getCreateIssueCriterionDisplayName({
      name: "Published criterion",
      gisSource: { provider: "cretevalley-gis", criterionId: "future-criterion-id" },
    })).toBe("Published criterion");
  });

  it("reports the effective evaluation mode from model support and the saved GIS choice", () => {
    const model = { apiModelKey: "TOPSIS", evaluationStructureKey: "alternativeCriteriaMatrix" };
    expect(supportsGisObjectiveAutomation(model)).toBe(true);
    expect(getEffectiveGisEvaluationMode({ gisEvaluationMode: "expert" }, model)).toBe("expert");
    expect(getEffectiveGisEvaluationMode({}, model)).toBe("objective");
    expect(getEffectiveGisEvaluationMode({}, { apiModelKey: "ARAS" })).toBe("expert");
  });
});
