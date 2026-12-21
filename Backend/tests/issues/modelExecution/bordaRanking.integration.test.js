import { describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { IssueScenario } from "../../../models/IssueScenarios.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { buildIssueModelExecutionResult } from "../../../modules/issues/modelExecution/buildIssueModelExecutionResult.js";
import { executeScenarioModel } from "../../../modules/issues/modelExecution/executeScenarioModel.js";
import { isValidBordaRankingEvidence } from "../../../modules/issues/modelExecution/validateBordaRankingEvidence.js";
import { normalizeModelExecutionResult } from "../../../modules/issues/modelExecution/normalizeModelExecutionResult.js";
import { setupMongoDbTestHooks } from "../../setup/database.js";

setupMongoDbTestHooks();
const fixture = () => ({
  rankedAlternatives: [
    { alternativeId: "A", name: "A", score: 5, rank: 1 },
    { alternativeId: "B", name: "B", score: 5, rank: 1 },
    { alternativeId: "C", name: "C", score: 2, rank: 3 },
  ],
  collectiveEvaluations: {}, plotsGraphic: {}, consensusMeasure: null,
  rawOutput: {
    collective_matrix: [[3, 2], [2, 3], [1, 1]], matrix_used: [[3, 2], [2, 3], [1, 1]],
    collective_scores: [5, 5, 2], collective_ranking: [0, 1, 2],
    bordaRanking: { version: 2, status: "shared-points", alternativeIds: ["A", "B", "C"],
      criterionIds: ["c", "d"], directions: ["max", "max"], retainedCriterionIds: ["c", "d"],
      pointsDoubled: [[6, 4], [4, 6], [2, 2]], points: [[3, 2], [2, 3], [1, 1]],
      scores: [5, 5, 2], order: [0, 1, 2], ranks: [1, 1, 3] },
  },
});
const build = (result, apiModelKey = "borda") => buildIssueModelExecutionResult({
  issue: { apiModelKey, inputContractVersion: 1, apiEndpoint: { path: "/borda" } },
  result, structureKey: "alternativeCriteriaMatrix",
});

describe("Borda-specific ranking evidence and persistence", () => {
  it("round-trips official shared ranks, raw evidence and a scenario independently", async () => {
    const result = fixture();
    expect(isValidBordaRankingEvidence(result)).toBe(true);
    const built = build(result);
    const issue = new mongoose.Types.ObjectId(), user = new mongoose.Types.ObjectId();
    const stage = await IssueStageResult.create({ issue, stage: "alternativeEvaluation",
      result: { standardResult: built, modelExecution: built.modelExecution, rawOutput: built.rawOutput } });
    const scenario = await IssueScenario.create({ issue, createdBy: user, targetModel: new mongoose.Types.ObjectId(),
      phaseResults: [{ phase: 0, requestSnapshot: { apiModelKey: "borda" },
        result: { standardResult: built, modelExecution: built.modelExecution, rawOutput: built.rawOutput },
        execution: { attemptId: new mongoose.Types.ObjectId(), startedAt: new Date(), completedAt: new Date() } }] });
    for (const persisted of [(await IssueStageResult.findById(stage._id).lean()).result,
      (await IssueScenario.findById(scenario._id).lean()).phaseResults[0].result]) {
      expect(persisted.standardResult.rankedAlternatives.map((r) => r.rank)).toEqual([1, 1, 3]);
      expect(persisted.rawOutput.bordaRanking).toEqual(result.rawOutput.bordaRanking);
      expect(isValidBordaRankingEvidence({ ...persisted.standardResult, rawOutput: persisted.rawOutput })).toBe(true);
    }
  });
  it("rejects altered evidence and keeps other model and legacy rank guards strict", () => {
    for (const change of [
      (r) => { r.rawOutput.bordaRanking.pointsDoubled[0][0]--; },
      (r) => { r.rawOutput.bordaRanking.ranks[1] = 2; },
      (r) => { r.rawOutput.bordaRanking.alternativeIds[1] = "A"; },
      (r) => { r.rankedAlternatives[1].score = 4; },
      (r) => { r.rawOutput.matrix_used[0][0] = 2; },
    ]) {
      const result = fixture(); change(result);
      expect(isValidBordaRankingEvidence(result)).toBe(false);
      expect(() => build(result)).toThrow(/Invalid Borda/);
    }
    expect(() => build(fixture(), "topsis")).toThrow(/rank/);
    const legacy = fixture(); legacy.rawOutput.bordaRanking = { version: 1 };
    expect(() => build(legacy)).toThrow(/rank/);
    expect(() => normalizeModelExecutionResult({ result: fixture() })).toThrow(/rank/);
  });
  it("accepts fractional criterion ties and detects fabricated points", () => {
    const r = fixture();
    r.rankedAlternatives = [
      { alternativeId: "A", name: "A", score: 5.5, rank: 1 },
      { alternativeId: "B", name: "B", score: 4.5, rank: 2 },
      { alternativeId: "C", name: "C", score: 2, rank: 3 },
    ];
    r.rawOutput = { collective_matrix: [[7, 5], [7, 6], [3, 7]], matrix_used: [[7, 5], [7, 6], [3, 7]],
      collective_scores: [5.5, 4.5, 2], collective_ranking: [0, 1, 2],
      bordaRanking: { version: 2, status: "ranked", alternativeIds: ["A", "B", "C"], criterionIds: ["c", "d"],
        directions: ["max", "min"], retainedCriterionIds: ["c", "d"], pointsDoubled: [[5, 6], [5, 4], [2, 2]],
        points: [[2.5, 3], [2.5, 2], [1, 1]], scores: [5.5, 4.5, 2], order: [0, 1, 2], ranks: [1, 2, 3] } };
    expect(isValidBordaRankingEvidence(r)).toBe(true);
    expect(build(r).rankedAlternatives[0].score).toBe(5.5);
    r.rawOutput.bordaRanking.points[0][0] = 3;
    expect(isValidBordaRankingEvidence(r)).toBe(false);
  });
  it("accepts a single alternative without inventing a comparison", () => {
    const r = fixture();
    r.rankedAlternatives = [{ alternativeId: "A", name: "A", score: 2, rank: 1 }];
    r.rawOutput = { collective_matrix: [[3, 2]], matrix_used: [[3, 2]], collective_scores: [2], collective_ranking: [0],
      bordaRanking: { version: 2, status: "no-discrimination", alternativeIds: ["A"], criterionIds: ["c", "d"],
        directions: ["max", "max"], retainedCriterionIds: ["c", "d"], pointsDoubled: [[2, 2]],
        points: [[1, 1]], scores: [2], order: [0], ranks: [1] } };
    expect(isValidBordaRankingEvidence(r)).toBe(true);
    expect(build(r).rankedAlternatives[0].rank).toBe(1);
  });
  it("tracks a compatible Borda scenario execution without relaxing another target", async () => {
    const invoke = (result, key) => executeScenarioModel({
      requestPayload: { synthetic: true },
      targetRuntimeSnapshot: { targetApiModelKey: key, targetApiEndpoint: { path: `/${key}` },
        targetEvaluationStructureKey: "alternativeCriteriaMatrix" },
      decisionModelsServiceBaseUrl: "http://isolated.invalid",
      httpClient: { post: async () => ({ status: 200, data: { success: true, data: result } }) },
      executionAttemptInput: { issue: null, scope: "issueCreation", actorType: "system",
        correlationId: "borda-scenario-test", evaluationStage: "alternativeEvaluation",
        modelContext: { apiModelKey: key, apiEndpointPath: `/${key}` } },
    });
    const result = await invoke(fixture(), "borda");
    expect(result.standardResult.rankedAlternatives.map((r) => r.rank)).toEqual([1, 1, 3]);
    expect((await IssueExecutionAttempt.findById(result.executionAttempt._id).lean()).normalizedResult.rawOutput.bordaRanking.version).toBe(2);
    const corrupt = fixture(); corrupt.rawOutput.bordaRanking.ranks[1] = 2;
    // Scenario normalization retains its pre-existing behavior for other targets.
    expect((await invoke(corrupt, "topsis")).standardResult.rankedAlternatives.map((r) => r.rank)).toEqual([1, 1, 3]);
    await expect(invoke(corrupt, "borda")).rejects.toThrow(/Invalid Borda/);
  });
});
