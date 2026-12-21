import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { IssueScenario } from "../../../models/IssueScenarios.js";
import { Participation } from "../../../models/Participations.js";
import { buildIssueModelExecutionResult } from "../../../modules/issues/modelExecution/buildIssueModelExecutionResult.js";
import { executeScenarioModel } from "../../../modules/issues/modelExecution/executeScenarioModel.js";
import { isValidArasRankingEvidence } from "../../../modules/issues/modelExecution/validateArasRankingEvidence.js";
import { makeArasSensitivityBase, readArasWeightSensitivity } from "../../../modules/issues/aras/arasSensitivity.js";
import { buildScenarioCompatibilityMetadata } from "../../../modules/issues/scenarios/validateScenarioModelCompatibility.js";
import { createConfirmedUser, createIssueFixture, createIssueModel } from "../../setup/fixtures.js";
import { setupMongoDbTestHooks } from "../../setup/database.js";

setupMongoDbTestHooks();
const fixture = () => JSON.parse(readFileSync(new URL("./numericFixture.json", import.meta.url), "utf8"));
const build = (result, key = "aras") => buildIssueModelExecutionResult({
  issue: { apiModelKey: key, inputContractVersion: 1, apiEndpoint: { path: "/" + key } },
  result, structureKey: "alternativeCriteriaMatrix",
});

async function setup() {
  const owner = await createConfirmedUser(), model = await createIssueModel({ apiModelKey: "aras" });
  const issue = await createIssueFixture({ ownerId: owner._id, modelId: model._id, apiModelKey: "aras",
    active: false, currentStage: "finished", apiEndpoint: { method: "POST", path: "/aras" },
    modelParameters: { weights: { x: .6, y: .4 } } });
  const stageId = new mongoose.Types.ObjectId(), attemptId = new mongoose.Types.ObjectId();
  const result = fixture(), request = { context: { issue: { id: String(issue._id) },
    structure: { key: "alternativeCriteriaMatrix", stage: "alternativeEvaluation" },
    alternatives: ["A","B","C"].map((id) => ({ id, name: id })),
    criteria: ["x","y"].map((id, i) => ({ id, name: id, type: i ? "cost" : "benefit",
      expressionDomain: { typeKey: "numericContinuous" } })) }, modelParameters: { weights: { x: .6, y: .4 } } };
  const standardResult = { rankedAlternatives: result.rankedAlternatives, collectiveEvaluations: result.collectiveEvaluations,
    plotsGraphic: {}, consensusMeasure: null };
  const stage = await IssueStageResult.create({ _id: stageId, issue: issue._id, stage: "alternativeEvaluation",
    consensusPhase: 0, executionAttempt: attemptId, result: { standardResult,
      modelExecution: { apiModelKey: "aras", structureKey: "alternativeCriteriaMatrix" }, rawOutput: result.rawOutput } });
  await IssueExecutionAttempt.create({ _id: attemptId, issue: issue._id, scope: "issueStage",
    actorType: "user", actorUser: owner._id, correlationId: randomUUID(), evaluationStage: "alternativeEvaluation",
    issueStage: "alternativeEvaluation", consensusPhase: 0,
    modelContext: { modelId: model._id, apiModelKey: "aras", apiEndpointPath: "/aras", evaluationStructureKey: "alternativeCriteriaMatrix" },
    request: { method: "POST", apiEndpointPath: "/aras", body: request }, status: "succeeded",
    startedAt: new Date(), completedAt: new Date(), normalizedResult: result,
    application: { status: "applied", entityType: "stageResult", entityId: stageId, resultSnapshot: stage.toObject() } });
  return { issue, owner, stageId, attemptId, auth: { issueId: String(issue._id), userId: String(owner._id) } };
}

describe("ARAS native evidence", () => {
  it("validates the native result and rejects altered evidence", () => {
    expect(isValidArasRankingEvidence(fixture())).toBe(true);
    for (const change of [(r) => { r.rawOutput.arasRanking.exactScores[0] = "1/1"; },
      (r) => { r.rawOutput.arasUtilities.exactIdealTotal = "0/1"; },
      (r) => { r.rawOutput.arasRanking.version = 2; }, (r) => { r.rawOutput.arasUtilities.retainedIndices = []; },
      (r) => { r.rawOutput.arasUtilities.weightedMatrix[0][0] = 0; }]) {
      const r = fixture(); change(r);
      expect(isValidArasRankingEvidence(r)).toBe(false);
      expect(() => build(r)).toThrow(/Invalid ARAS/);
    }
    const historical = fixture(); delete historical.rawOutput.arasRanking;
    expect(build(historical).rankedAlternatives).toEqual(historical.rankedAlternatives);
  });
  it("preserves shared ranks and undefined flat scales through stage persistence", async () => {
    const cases = JSON.parse(readFileSync(new URL("./edgeFixtures.json", import.meta.url), "utf8"));
    for (const [name, result] of Object.entries(cases)) {
      expect(isValidArasRankingEvidence(result)).toBe(true);
      const built = build(result);
      const stage = await IssueStageResult.create({ issue: new mongoose.Types.ObjectId(), stage: "alternativeEvaluation",
        result: { standardResult: built, modelExecution: built.modelExecution, rawOutput: built.rawOutput } });
      const stored = await IssueStageResult.findById(stage._id).lean();
      expect(stored.result.standardResult.rankedAlternatives.map((a) => a.rank)).toEqual(name === "tied" ? [1,1,3] : [1,1,1]);
      expect(stored.result.rawOutput.arasUtilities.scaleDefined).toBe(name === "tied");
    }
  });
  it("persists exact ranks through stage and compatible ordinary scenario execution", async () => {
    const result = fixture(), built = build(result);
    const stage = await IssueStageResult.create({ issue: new mongoose.Types.ObjectId(), stage: "alternativeEvaluation",
      result: { standardResult: built, modelExecution: built.modelExecution, rawOutput: built.rawOutput } });
    expect((await IssueStageResult.findById(stage._id).lean()).result.rawOutput.arasRanking).toEqual(result.rawOutput.arasRanking);
    const run = await executeScenarioModel({ requestPayload: {}, targetRuntimeSnapshot: { targetApiModelKey: "aras",
      targetApiEndpoint: { path: "/aras" }, targetEvaluationStructureKey: "alternativeCriteriaMatrix" },
      decisionModelsServiceBaseUrl: "http://isolated.invalid", httpClient: { post: async () => ({ status: 200, data: { success: true, data: result } }) },
      executionAttemptInput: { issue: null, scope: "issueCreation", actorType: "system", correlationId: randomUUID(),
        evaluationStage: "alternativeEvaluation", modelContext: { apiModelKey: "aras", apiEndpointPath: "/aras" } } });
    expect(run.standardResult.rankedAlternatives.map((r) => r.rank)).toEqual([1,2,3]);
    expect((await IssueExecutionAttempt.findById(run.executionAttempt._id).lean()).normalizedResult.rawOutput.arasRanking.version).toBe(1);
    expect(buildScenarioCompatibilityMetadata({ issue: { model: "topsis", inputContractVersion: 1,
      evaluationStructureKey: "alternativeCriteriaMatrix", isConsensus: false }, targetModel: {
      _id: "aras", evaluationStructureKey: "alternativeCriteriaMatrix", supportsConsensus: false,
      supportedExpressionDomains: [{ typeKey: "numericContinuous" }] },
      issueDomainSnapshots: [{ _id: "x", typeKey: "numericContinuous" }] }).compatible).toBe(true);
    expect(await IssueScenario.countDocuments()).toBe(0);
  });
  it("binds read-only sensitivity to the applied snapshot and authorized users", async () => {
    const f = await setup(), expert = await createConfirmedUser(), stranger = await createConfirmedUser();
    await Participation.create({ issue: f.issue._id, expert: expert._id, invitationStatus: "accepted" });
    const stage = await IssueStageResult.findById(f.stageId).lean(), attempt = await IssueExecutionAttempt.findById(f.attemptId).lean();
    const base = makeArasSensitivityBase({ issue: f.issue.toObject(), stage, attempt });
    const client = { post: vi.fn(async (_url, { criterionId }) => ({ data: { success: true, data: {
      version: 1, criterionId, alternativeIds: ["A","B","C"],
      samples: Array.from({ length: 101 }, (_, i) => ({ weight: i / 100, status: "valid",
        scores: [12/13,11/13,22/39], ranks: [1,2,3] })) } } })) };
    const query = { criterionId: "x", executionAttemptId: String(f.attemptId), snapshotHash: base.token.snapshotHash };
    expect((await readArasWeightSensitivity({ ...f.auth, userId: expert._id, query }, { httpClient: client })).samples).toHaveLength(101);
    await expect(readArasWeightSensitivity({ ...f.auth, userId: stranger._id, query }, { httpClient: client })).rejects.toMatchObject({ statusCode: 403 });
    await expect(readArasWeightSensitivity({ ...f.auth, query: { ...query, snapshotHash: "0".repeat(64) } }, { httpClient: client })).rejects.toMatchObject({ statusCode: 409 });
    await expect(readArasWeightSensitivity({ ...f.auth, query: { ...query, scores: "[1]" } }, { httpClient: client })).rejects.toMatchObject({ statusCode: 400 });
    expect(() => makeArasSensitivityBase({ issue: f.issue.toObject(), stage, attempt: { ...attempt, request: { ...attempt.request, method: "GET" } } })).toThrow();
    expect(client.post).toHaveBeenCalledTimes(1);
    expect(await IssueStageResult.findById(f.stageId).lean()).toEqual(stage);
    expect(await IssueExecutionAttempt.findById(f.attemptId).lean()).toEqual(attempt);
    expect(await IssueScenario.countDocuments()).toBe(0);
  });
});
