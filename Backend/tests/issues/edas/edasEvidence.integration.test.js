import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { IssueScenario } from "../../../models/IssueScenarios.js";
import { Participation } from "../../../models/Participations.js";
import { buildIssueModelExecutionResult } from "../../../modules/issues/modelExecution/buildIssueModelExecutionResult.js";
import { executeScenarioModel } from "../../../modules/issues/modelExecution/executeScenarioModel.js";
import { isValidEdasRankingEvidence } from "../../../modules/issues/modelExecution/validateEdasRankingEvidence.js";
import { readEdasWeightSensitivity, makeEdasSensitivityBase } from "../../../modules/issues/edas/edasSensitivity.js";
import { buildScenarioCompatibilityMetadata } from "../../../modules/issues/scenarios/validateScenarioModelCompatibility.js";
import { createConfirmedUser, createIssueFixture, createIssueModel } from "../../setup/fixtures.js";
import { setupMongoDbTestHooks } from "../../setup/database.js";

setupMongoDbTestHooks();
const clone = (x) => structuredClone(x);
function fixture() {
  const scores = [1, .7, 0];
  return { rankedAlternatives: ["A", "B", "C"].map((id, i) => ({ alternativeId: id, name: id, score: scores[i], rank: i + 1 })),
    collectiveEvaluations: { A: { x: 8, y: 5 }, B: { x: 6, y: 4 }, C: { x: 4, y: 6 } },
    plotsGraphic: {}, consensusMeasure: null,
    rawOutput: { collective_matrix: [[8,5],[6,4],[4,6]], matrix_used: [[8,5],[6,4],[4,6]], weights_used: [.6,.4],
      collective_scores: scores, a_s: scores, collective_ranking: [0,1,2], plots_graphic: {},
      edasRanking: { version: 1, alternativeIds: ["A","B","C"], criterionIds: ["x","y"], directions: ["max","min"],
        weights: [.6,.4], exactMatrix: [["8/1","5/1"],["6/1","4/1"],["4/1","6/1"]],
        exactScores: ["1/1","7/10","0/1"], ranks: [1,2,3], status: "ranked", leaderIndices: [0],
        lastIndices: [2], leaderIds: ["A"], lastIds: ["C"] },
      edasDistances: { averages: [6,5], criterionStates: ["active","active"],
        pda: [[1/3,0],[0,.2],[0,0]], nda: [[0,0],[0,0],[1/3,.2]],
        sp: [.2,.08,0], sn: [0,0,.28], nsp: [1,.4,0], nsn: [1,1,0],
        exactSp: ["1/5","2/25","0/1"], exactSn: ["0/1","0/1","7/25"] } } };
}
const build = (result, key = "edas") => buildIssueModelExecutionResult({
  issue: { apiModelKey: key, inputContractVersion: 1, apiEndpoint: { path: "/" + key } },
  result, structureKey: "alternativeCriteriaMatrix",
});

async function setup() {
  const owner = await createConfirmedUser(), model = await createIssueModel({ apiModelKey: "edas" });
  const issue = await createIssueFixture({ ownerId: owner._id, modelId: model._id, apiModelKey: "edas",
    active: false, currentStage: "finished", apiEndpoint: { method: "POST", path: "/edas" },
    modelParameters: { weights: { x: .6, y: .4 } } });
  const stageId = new mongoose.Types.ObjectId(), attemptId = new mongoose.Types.ObjectId();
  const raw = fixture(), request = { context: { issue: { id: String(issue._id) },
    structure: { key: "alternativeCriteriaMatrix", stage: "alternativeEvaluation" },
    alternatives: ["A","B","C"].map((id) => ({ id, name: id })),
    criteria: ["x","y"].map((id, i) => ({ id, name: id, type: i ? "cost" : "benefit",
      expressionDomain: { typeKey: "numericContinuous" } })) }, modelParameters: { weights: { x: .6, y: .4 } }, evaluations: [] };
  const standardResult = { rankedAlternatives: raw.rankedAlternatives, collectiveEvaluations: raw.collectiveEvaluations,
    plotsGraphic: raw.plotsGraphic, consensusMeasure: null };
  const stage = await IssueStageResult.create({ _id: stageId, issue: issue._id, stage: "alternativeEvaluation",
    consensusPhase: 0, executionAttempt: attemptId, result: { standardResult,
      modelExecution: { apiModelKey: "edas", structureKey: "alternativeCriteriaMatrix" }, rawOutput: raw.rawOutput } });
  await IssueExecutionAttempt.create({ _id: attemptId, issue: issue._id, scope: "issueStage",
    actorType: "user", actorUser: owner._id, correlationId: randomUUID(), evaluationStage: "alternativeEvaluation",
    issueStage: "alternativeEvaluation", consensusPhase: 0,
    modelContext: { modelId: model._id, apiModelKey: "edas", apiEndpointPath: "/edas", evaluationStructureKey: "alternativeCriteriaMatrix" },
    request: { method: "POST", apiEndpointPath: "/edas", body: request }, status: "succeeded",
    startedAt: new Date(), completedAt: new Date(), normalizedResult: raw,
    application: { status: "applied", entityType: "stageResult", entityId: stageId, resultSnapshot: stage.toObject() } });
  return { issue, owner, model, stageId, attemptId, auth: { issueId: String(issue._id), userId: String(owner._id) } };
}

describe("EDAS evidence, scenarios and read-only sensitivity", () => {
  it("preserves native ranks through stage and compatible scenario normalization", async () => {
    const input = fixture();
    expect(isValidEdasRankingEvidence(input)).toBe(true);
    const built = build(input);
    const stage = await IssueStageResult.create({ issue: new mongoose.Types.ObjectId(), stage: "alternativeEvaluation",
      result: { standardResult: built, modelExecution: built.modelExecution, rawOutput: built.rawOutput } });
    expect((await IssueStageResult.findById(stage._id).lean()).result.rawOutput.edasRanking).toEqual(input.rawOutput.edasRanking);
    const run = await executeScenarioModel({ requestPayload: {}, targetRuntimeSnapshot: { targetApiModelKey: "edas",
      targetApiEndpoint: { path: "/edas" }, targetEvaluationStructureKey: "alternativeCriteriaMatrix" },
      decisionModelsServiceBaseUrl: "http://isolated.invalid", httpClient: { post: async () => ({ status: 200, data: { success: true, data: input } }) },
      executionAttemptInput: { issue: null, scope: "issueCreation", actorType: "system", correlationId: randomUUID(),
        evaluationStage: "alternativeEvaluation", modelContext: { apiModelKey: "edas", apiEndpointPath: "/edas" } } });
    expect(run.standardResult.rankedAlternatives.map((r) => r.rank)).toEqual([1,2,3]);
    expect((await IssueExecutionAttempt.findById(run.executionAttempt._id).lean()).normalizedResult.rawOutput.edasRanking.version).toBe(1);
    expect(await IssueScenario.countDocuments()).toBe(0);
  });
  it("preserves exact shared EDAS ranks through the stage schema", async () => {
    const r = fixture(), raw = r.rawOutput, e = raw.edasRanking;
    raw.collective_matrix = raw.matrix_used = [[8,5],[8,5],[4,6]];
    raw.collective_scores = raw.a_s = [1,1,0];
    e.exactMatrix = [["8/1","5/1"],["8/1","5/1"],["4/1","6/1"]];
    e.exactScores = ["1/1","1/1","0/1"]; e.ranks = [1,1,3]; e.status = "shared-lead";
    e.leaderIndices = [0,1]; e.leaderIds = ["A","B"];
    raw.edasDistances = { averages: [20/3,16/3], criterionStates: ["active","active"],
      pda: [[.2,1/16],[.2,1/16],[0,0]], nda: [[0,0],[0,0],[.4,1/8]],
      sp: [.145,.145,0], sn: [0,0,.29], nsp: [1,1,0], nsn: [1,1,0],
      exactSp: ["29/200","29/200","0/1"], exactSn: ["0/1","0/1","29/100"] };
    r.collectiveEvaluations.B = { x: 8, y: 5 };
    r.rankedAlternatives[1].score = 1; r.rankedAlternatives[1].rank = 1;
    expect(isValidEdasRankingEvidence(r)).toBe(true);
    const built = build(r);
    const stage = await IssueStageResult.create({ issue: new mongoose.Types.ObjectId(), stage: "alternativeEvaluation",
      result: { standardResult: built, modelExecution: built.modelExecution, rawOutput: built.rawOutput } });
    expect((await IssueStageResult.findById(stage._id).lean()).result.standardResult.rankedAlternatives.map((a) => a.rank)).toEqual([1,1,3]);
  });
  it("rejects altered evidence without relaxing other model guards", () => {
    for (const change of [(r) => { r.rawOutput.edasRanking.exactScores[1] = "1/2"; },
      (r) => { r.rawOutput.edasRanking.ranks[1] = 1; }, (r) => { r.rawOutput.edasRanking.exactMatrix[0] = []; },
      (r) => { r.rawOutput.edasDistances.nsp = null; }, (r) => { r.rawOutput.edasRanking.version = 2; }]) {
      const r = fixture(); change(r);
      expect(isValidEdasRankingEvidence(r)).toBe(false);
      expect(() => build(r)).toThrow(/Invalid EDAS/);
    }
    const tied = fixture(); tied.rankedAlternatives[1].rank = 1; tied.rankedAlternatives[1].score = 1;
    expect(() => build(tied, "topsis")).toThrow();
    expect(() => build(tied, "vikor")).toThrow();
  });
  it("authorizes accepted participants, rejects stale/forged requests and never writes", async () => {
    const f = await setup(), expert = await createConfirmedUser(), stranger = await createConfirmedUser();
    await Participation.create({ issue: f.issue._id, expert: expert._id, invitationStatus: "accepted" });
    const stage = await IssueStageResult.findById(f.stageId).lean(), attempt = await IssueExecutionAttempt.findById(f.attemptId).lean();
    const base = makeEdasSensitivityBase({ issue: f.issue.toObject(), stage, attempt });
    const client = { post: vi.fn(async (_url, { criterionId }) => ({ data: { success: true, data: {
      version: 1, criterionId, alternativeIds: ["A","B","C"],
      samples: Array.from({ length: 101 }, (_, i) => ({ weight: i / 100, status: "valid", scores: [1,.7,0], ranks: [1,2,3] }))
    } } })) };
    const query = { criterionId: "x", executionAttemptId: String(f.attemptId), snapshotHash: base.token.snapshotHash };
    expect((await readEdasWeightSensitivity({ ...f.auth, userId: expert._id, query }, { httpClient: client })).samples).toHaveLength(101);
    await expect(readEdasWeightSensitivity({ ...f.auth, userId: stranger._id, query }, { httpClient: client })).rejects.toMatchObject({ statusCode: 403 });
    await expect(readEdasWeightSensitivity({ ...f.auth, query: { ...query, snapshotHash: "0".repeat(64) } }, { httpClient: client })).rejects.toMatchObject({ statusCode: 409 });
    await expect(readEdasWeightSensitivity({ ...f.auth, query: { ...query, scores: "[1]" } }, { httpClient: client })).rejects.toMatchObject({ statusCode: 400 });
    expect(client.post).toHaveBeenCalledTimes(1);
    expect(await IssueStageResult.findById(f.stageId).lean()).toEqual(stage);
    expect(await IssueExecutionAttempt.findById(f.attemptId).lean()).toEqual(attempt);
    expect(await IssueScenario.countDocuments()).toBe(0);
    const compatibility = buildScenarioCompatibilityMetadata({ issue: { model: "topsis", inputContractVersion: 1, evaluationStructureKey: "alternativeCriteriaMatrix",
      isConsensus: false, currentStage: "finished", active: false }, targetModel: { _id: "edas", evaluationStructureKey: "alternativeCriteriaMatrix",
      supportsConsensus: false, supportedExpressionDomains: [{ typeKey: "numericContinuous" }] },
      issueDomainSnapshots: [{ _id: "x", typeKey: "numericContinuous" }], targetRuntimeSnapshot: {
        targetEvaluationStructureKey: "alternativeCriteriaMatrix", targetSupportsConsensus: false },
      targetModelSupportedExpressionDomains: [{ typeKey: "numericContinuous" }] });
    expect(compatibility.compatible).toBe(true);
  });
});
