import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { isValidMarcosRankingEvidence } from "../../../modules/issues/modelExecution/validateMarcosRankingEvidence.js";
import { buildIssueModelExecutionResult } from "../../../modules/issues/modelExecution/buildIssueModelExecutionResult.js";
import { executeScenarioModel } from "../../../modules/issues/modelExecution/executeScenarioModel.js";
import { makeMarcosSensitivityBase, readMarcosWeightSensitivity } from "../../../modules/issues/marcos/marcosSensitivity.js";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { getIssueByIdOrThrow, assertUserCanAccessIssue } from "../../../modules/issues/shared/queries.js";

vi.mock("../../../modules/issues/shared/queries.js", () => ({
  getIssueByIdOrThrow: vi.fn(), assertUserCanAccessIssue: vi.fn(),
}));
vi.mock("../../../modules/issues/modelExecution/executionEvidence.js", () => ({
  executeTrackedDecisionModelRequest: vi.fn(async ({ normalize }) => ({
    result: await normalize(fixture().regular), attempt: { _id: "a".repeat(24) },
  })),
}));
const fixture = () => JSON.parse(readFileSync(new URL("./numericFixture.json", import.meta.url), "utf8"));
const build = (result) => buildIssueModelExecutionResult({
  issue: { apiModelKey: "marcos", inputContractVersion: 1, apiEndpoint: { path: "/marcos" } },
  result, structureKey: "alternativeCriteriaMatrix",
});

function snapshot() {
  const result = fixture().regular, e = result.rawOutput.marcosRanking;
  const issue = { _id: "1".repeat(24), model: "model", apiModelKey: "marcos",
    evaluationStructureKey: "alternativeCriteriaMatrix", apiEndpoint: { path: "/marcos" },
    active: false, currentStage: "finished", consensusPhase: 0, inputContractVersion: 1,
    modelParameters: { weights: { x: .6, y: .4 } } };
  const request = { context: { issue: { id: issue._id }, structure: { key: "alternativeCriteriaMatrix", stage: "alternativeEvaluation" },
    alternatives: e.alternativeIds.map((id) => ({ id, name: id })),
    criteria: e.criterionIds.map((id,i) => ({ id, name: id, type: i ? "cost" : "benefit",
      expressionDomain: { typeKey: "numericContinuous" } })) }, modelParameters: issue.modelParameters };
  const standardResult = { rankedAlternatives: result.rankedAlternatives, collectiveEvaluations: result.collectiveEvaluations,
    plotsGraphic: {}, consensusMeasure: null };
  const stage = { _id: "2".repeat(24), executionAttempt: "a".repeat(24), result: { standardResult,
    rawOutput: result.rawOutput, modelExecution: { apiModelKey: "marcos", structureKey: "alternativeCriteriaMatrix" } } };
  const attempt = { _id: stage.executionAttempt, modelContext: { apiModelKey: "marcos", modelId: issue.model,
    evaluationStructureKey: "alternativeCriteriaMatrix" }, request: { method: "POST", apiEndpointPath: "/marcos", body: request },
    normalizedResult: result, application: { resultSnapshot: structuredClone(stage) } };
  return { issue, stage, attempt };
}

describe("MARCOS versioned evidence", () => {
  it("accepts native results, rejects altered ratios and preserves historical results", () => {
    const cases = fixture();
    for (const result of Object.values(cases)) {
      expect(isValidMarcosRankingEvidence(result)).toBe(true);
      expect(build(result).rankedAlternatives.map((r) => r.rank)).toEqual(result.rankedAlternatives.map((r) => r.rank));
    }
    for (const change of [(r) => { r.rawOutput.marcosUtilities.exactFMinus[0] = "1/1"; },
      (r) => { r.rawOutput.marcosUtilities.exactKMinus[0] = "0/1"; },
      (r) => { r.rawOutput.marcosRanking.exactScores[0] = "1/1"; },
      (r) => { r.rawOutput.marcosRanking.version = 2; }]) {
      const result = fixture().regular; change(result);
      expect(isValidMarcosRankingEvidence(result)).toBe(false);
      expect(() => build(result)).toThrow(/Invalid MARCOS/);
    }
    const historical = cases.regular; delete historical.rawOutput.marcosRanking;
    expect(build(historical).rankedAlternatives).toEqual(historical.rankedAlternatives);
  });
  it("accepts shared ranks in an ordinary compatible scenario", async () => {
    const run = await executeScenarioModel({ requestPayload: {},
      targetRuntimeSnapshot: { targetApiModelKey: "marcos", targetApiEndpoint: { path: "/marcos" },
        targetEvaluationStructureKey: "alternativeCriteriaMatrix" } });
    expect(run.standardResult.rankedAlternatives.map((r) => r.rank)).toEqual([1,2,3]);
  });
  it("binds read-only sensitivity to the authorized snapshot", async () => {
    const f = snapshot(), base = makeMarcosSensitivityBase(f);
    expect(base.token.snapshotHash).toMatch(/^[a-f0-9]{64}$/);
    getIssueByIdOrThrow.mockResolvedValue(f.issue);
    assertUserCanAccessIssue.mockResolvedValue(undefined);
    vi.spyOn(IssueStageResult, "findOne").mockReturnValue({ lean: async () => f.stage });
    vi.spyOn(IssueExecutionAttempt, "findOne").mockReturnValue({ lean: async () => f.attempt });
    const e = base.evidence, scores = f.stage.result.rawOutput.collective_scores;
    const client = { post: vi.fn(async () => ({ data: { success: true, data: { version: 1, criterionId: "x",
      alternativeIds: e.alternativeIds, samples: Array.from({ length: 101 }, (_, i) =>
        ({ weight: i/100, status: "valid", scores, ranks: e.ranks })) } } })) };
    const args = { issueId: f.issue._id, userId: "owner", query: { criterionId: "x",
      executionAttemptId: f.attempt._id, snapshotHash: base.token.snapshotHash } };
    expect((await readMarcosWeightSensitivity(args, { httpClient: client })).base).toEqual(base.token);
    await expect(readMarcosWeightSensitivity({ ...args, query: { ...args.query, snapshotHash: "0".repeat(64) } },
      { httpClient: client })).rejects.toThrow(/snapshot/);
    assertUserCanAccessIssue.mockRejectedValueOnce(new Error("denied"));
    await expect(readMarcosWeightSensitivity(args, { httpClient: client })).rejects.toThrow("denied");
    expect(client.post).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });
});
