import { describe, expect, it } from "vitest";
import { getObjectiveValuesOrThrow } from "../../../modules/issues/evaluations/objectiveDecisionContract.js";
import { normalizeAlternativeCriteriaMatrix } from "../../../modules/decisionPlugins/evaluations/structures/alternativeCriteriaMatrix/operations/normalizeAlternativeCriteriaMatrix.js";
import { normalizeModelExecutionResult } from "../../../modules/issues/modelExecution/normalizeModelExecutionResult.js";
import { resolveActiveIssuePermissions } from "../../../modules/issues/active/resolveActiveIssuePermissions.js";

const alternatives = [{ id: "a" }, { id: "b" }];
const domain = { typeKey: "numericContinuous", definition: { min: 0, max: 1 } };
const cells = [
  { alternativeId: "a", status: "available", evaluationEligible: true, evaluationValue: 1978.9443359375, unit: "m" },
  { alternativeId: "b", status: "available", evaluationEligible: true, evaluationValue: -2, unit: "m" },
];
const criteria = [
  { id: "physical", evaluationMode: "objective", gisObjective: { evaluationMode: "objective", unit: "m", values: cells } },
  { id: "judgment", evaluationMode: "expert", expressionDomain: domain },
];
const payload = { a: { judgment: 0.2 }, b: { judgment: 0.8 } };
const normalize = (value, requireValue = true) => normalizeAlternativeCriteriaMatrix({
  payload: value, alternatives, criteria, requireValue,
});

describe("version 2 objective matrix", () => {
  it("stores only preferences and permits absent objective cells", () => {
    expect(normalize(payload)).toEqual(payload);
    expect(normalize({ a: { physical: cells[0].evaluationValue, judgment: 0.2 }, b: { judgment: 0.8 } })).toEqual(payload);
  });
  it("rejects altered measurements, units, identifiers, and incomplete preferences", () => {
    for (const physical of [0, null, { value: 1978.9443359375, unit: "km" }]) {
      expect(() => normalize({ ...payload, a: { ...payload.a, physical } })).toThrow();
    }
    expect(() => normalize({ ...payload, a: { ...payload.a, unknown: 1 } })).toThrow();
    expect(() => normalize({ ...payload, c: {} })).toThrow();
    expect(() => normalize({ ...payload, a: { judgment: "" } })).toThrow();
    expect(normalize({ ...payload, a: { judgment: "" } }, false).a.judgment).toBe("");
  });
  it("rejects a damaged snapshot even when the client omits the cell", () => {
    const invalid = structuredClone(criteria);
    invalid[0].gisObjective.values[0].unit = "km";
    expect(() => normalizeAlternativeCriteriaMatrix({
      payload, alternatives, criteria: invalid, requireValue: true,
    })).toThrow();
  });
  it("reconstructs precise values exclusively from the persisted snapshot", () => {
    const source = { criterion: "physical", evaluationMode: "objective", unit: "m",
      definitionVersion: "1", catalogVersion: "1", values: cells.map((cell) => ({
        ...cell, alternative: cell.alternativeId, publicationId: "publication", geometryId: "geometry",
        publicationSchemaVersion: "objective-comparison-publication-1.3",
        preparationFingerprint: "a".repeat(64), geometryRevision: 1, geometryFingerprint: "b".repeat(64),
        eligibilityPolicyId: "policy", eligibilityPolicyVersion: "1",
      })) };
    const issue = { gisIntegration: { criteria: [source], alternatives: cells.map((cell) => ({
      alternative: cell.alternativeId, geometryId: "geometry", geometryRevision: 1, geometryFingerprint: "b".repeat(64),
    })) } };
    expect(getObjectiveValuesOrThrow({ issue, criterionId: "physical", alternativeIds: ["a", "b"] }))
      .toEqual({ values: { a: cells[0].evaluationValue, b: -2 }, unit: "m" });
    expect(() => getObjectiveValuesOrThrow({ issue, criterionId: "physical", alternativeIds: ["a", "c"] })).toThrow();
  });
});

it("allows owner resolution without invented evaluations only for objective-only issues", () => {
  const args = { stage: "alternativeEvaluation", stageMeta: { label: "Evaluation" }, isIssueOwner: true,
    hasPending: false, totalAccepted: 0, completedWeightEvaluations: 0, completedAlternativeEvaluations: 0 };
  expect(resolveActiveIssuePermissions({ ...args, requiresAlternativeEvaluations: false }).canResolveIssue).toBe(true);
  expect(resolveActiveIssuePermissions(args).canResolveIssue).toBe(false);
});

it("accepts equal ranks only on the versioned path", () => {
  const result = { rankedAlternatives: [
    { alternativeId: "a", name: "A", score: 0.5, rank: 1 },
    { alternativeId: "b", name: "B", score: 0.5, rank: 1 },
  ], collectiveEvaluations: {}, plotsGraphic: {}, consensusMeasure: null, rawOutput: {} };
  expect(() => normalizeModelExecutionResult({ result })).toThrow();
  expect(normalizeModelExecutionResult({ result, options: { allowTies: true } }).rankedAlternatives).toHaveLength(2);
  result.rankedAlternatives[1].score = 0.3;
  expect(() => normalizeModelExecutionResult({ result, options: { allowTies: true } })).toThrow();
});
