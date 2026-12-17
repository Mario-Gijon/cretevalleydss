import { describe, expect, it, vi } from "vitest";
vi.mock("../../../src/features/decisionPlugins/evaluations/registry", () => ({
  supportsGisObjectiveValues: (key) => key === "alternativeCriteriaMatrix",
  EVALUATION_STAGES: { CRITERIA_WEIGHTING: "criteriaWeighting", ALTERNATIVE_EVALUATION: "alternativeEvaluation" },
  getDefaultEvaluationStructureEntryForStage: () => null,
}));
import {
  adaptLegacyDecisionCriteria, decisionDomainConfig, decisionVerificationMatches,
  getDecisionDomainLeaves, normalizeDecisionCriteria, setDecisionModes,
} from "../../../src/features/createIssue/logic/createIssueDecisionInput";
import { buildStoredCreateIssueData } from "../../../src/features/createIssue/logic/createIssueDraftState";
import { buildCreateIssueRequestPayload } from "../../../src/features/createIssue/logic/createIssuePayload";

const gis = { provider: "cretevalley-gis", publicationId: "publication", criterionId: "area" };
const legacy = [
  { id: "parent", name: "Group", children: [
    { id: "a", name: "Area", gisSource: gis, gisEvaluationMode: "objective", children: [] },
    { id: "b", name: "Slope", gisSource: { ...gis, criterionId: "slope" }, gisEvaluationMode: "expert", children: [] },
    { id: "c", name: "Access", children: [] },
  ] },
];
const domains = { mode: "byCriterion", domainsByCriterion: { Area: "old", Slope: "s", Access: "a" } };

describe("decision input draft configuration", () => {
  it("preserves explicit modes and restores the original default for unmarked GIS criteria", () => {
    const unmarked = [{ id: "a", name: "Area", gisSource: gis, children: [] }];
    const topsis = { apiModelKey: "topsis", evaluationStructureKey: "alternativeCriteriaMatrix" };
    expect(adaptLegacyDecisionCriteria(unmarked, topsis)[0].evaluationMode).toBe("objective");
    expect(adaptLegacyDecisionCriteria(unmarked, { apiModelKey: "other" })[0].evaluationMode).toBe("expert");
    expect(adaptLegacyDecisionCriteria(legacy, { apiModelKey: "other" })[0].children[0].evaluationMode).toBe("objective");
  });

  it("adapts only explicitly selected legacy modes while preserving identity and hierarchy", () => {
    const next = adaptLegacyDecisionCriteria(legacy);
    expect(next[0]).not.toHaveProperty("evaluationMode");
    expect(next[0].children.map((c) => c.evaluationMode)).toEqual(["objective", "expert", "expert"]);
    expect(next[0].children[0].gisSource).toEqual(gis);
    expect(next[0].children[0]).not.toHaveProperty("gisEvaluationMode");
    expect(legacy[0].children[0].gisEvaluationMode).toBe("objective");
    const switched = setDecisionModes(next, new Map([["parent", "objective"], ["c", "objective"], ["b", "objective"]]));
    expect(switched[0]).not.toHaveProperty("evaluationMode");
    expect(switched[0].children.map((c) => c.evaluationMode)).toEqual(["objective", "objective", "expert"]);
    expect(normalizeDecisionCriteria([{ ...next[0].children[0], children: [{ id: "new", name: "Child" }] }])[0])
      .not.toHaveProperty("evaluationMode");
  });

  it("assigns domains only to expert leaves and leaves legacy assignments untouched", () => {
    const criteria = adaptLegacyDecisionCriteria(legacy);
    expect(getDecisionDomainLeaves(criteria, 2).map((c) => c.name)).toEqual(["Slope", "Access"]);
    expect(decisionDomainConfig(domains, criteria, 2)).toEqual({
      mode: "byCriterion", domainsByCriterion: { Slope: "s", Access: "a" },
    });
    const allObjective = setDecisionModes(criteria, new Map([["a", "objective"], ["b", "objective"]]));
    expect(decisionDomainConfig(domains, allObjective, 2).domainsByCriterion).toEqual({ Access: "a" });
    expect(decisionDomainConfig({ mode: "global", globalDomainId: "g" },
      [{ id: "a", name: "Area", gisSource: gis, evaluationMode: "objective" }], 2)).toBeNull();
    expect(decisionDomainConfig(domains, legacy, undefined)).toBe(domains);
  });

  it("round trips the decision version separately from the draft format and blocks creation", () => {
    const criteria = adaptLegacyDecisionCriteria(legacy);
    const snapshot = buildStoredCreateIssueData({
      inputContractVersion: 2, legacyObjectiveReview: { criteria: legacy, expressionDomainConfig: domains },
      criteria, expressionDomainConfig: domains,
    });
    expect(snapshot).toMatchObject({ draftVersion: 1, inputContractVersion: 2, criteria });
    expect(snapshot.legacyObjectiveReview.criteria).toEqual(legacy);
    expect(buildCreateIssueRequestPayload({ allData: snapshot })).toMatchObject({ ok: false });
    expect(buildStoredCreateIssueData({ criteria: legacy })).not.toHaveProperty("inputContractVersion");
  });

  it("rejects stale versions, models, modes and duplicate reports", () => {
    const criteria = adaptLegacyDecisionCriteria(legacy);
    const result = { contractVersion: 2, draftVersion: 9, modelId: "model", criteria: [
      { criterionId: "a", requestedMode: "objective" }, { criterionId: "b", requestedMode: "expert" },
      { criterionId: "c", requestedMode: "expert" },
    ] };
    const expected = { version: 9, modelId: "model", criteria };
    expect(decisionVerificationMatches(result, expected)).toBe(true);
    for (const change of [{ version: 10 }, { modelId: "other" },
      { criteria: setDecisionModes(criteria, new Map([["a", "expert"]])) }]) {
      expect(decisionVerificationMatches(result, { ...expected, ...change })).toBe(false);
    }
    expect(decisionVerificationMatches({ ...result, criteria: [result.criteria[0], result.criteria[0], result.criteria[2]] }, expected)).toBe(false);
  });
});
