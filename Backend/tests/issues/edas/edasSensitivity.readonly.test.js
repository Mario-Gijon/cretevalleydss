import { beforeEach, describe, expect, it, vi } from "vitest";
import { Issue } from "../../../models/Issues.js";
import { Participation } from "../../../models/Participations.js";
import { ExitUserIssue } from "../../../models/ExitUserIssue.js";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { makeEdasSensitivityBase, readEdasWeightSensitivity } from "../../../modules/issues/edas/edasSensitivity.js";

const id = n => String(n).repeat(24);
const query = value => ({ select() { return this; }, session() { return this; }, lean: async () => value });

function fixture() {
  const rawOutput = { collective_matrix: [[8,5],[6,4],[4,6]], matrix_used: [[8,5],[6,4],[4,6]], weights_used: [.6,.4],
    collective_scores: [1,.7,0], a_s: [1,.7,0], collective_ranking: [0,1,2], plots_graphic: {},
    edasRanking: { version: 1, alternativeIds: ["A","B","C"], criterionIds: ["x","y"], directions: ["max","min"],
      weights: [.6,.4], exactMatrix: [["8/1","5/1"],["6/1","4/1"],["4/1","6/1"]],
      exactScores: ["1/1","7/10","0/1"], ranks: [1,2,3], status: "ranked", leaderIndices: [0], lastIndices: [2],
      leaderIds: ["A"], lastIds: ["C"] },
    edasDistances: { averages: [6,5], criterionStates: ["active","active"],
      pda: [[1/3,0],[0,.2],[0,0]], nda: [[0,0],[0,0],[1/3,.2]], sp: [.2,.08,0], sn: [0,0,.28],
      nsp: [1,.4,0], nsn: [1,1,0], exactSp: ["1/5","2/25","0/1"], exactSn: ["0/1","0/1","7/25"] } };
  const standardResult = { rankedAlternatives: ["A","B","C"].map((alternativeId, i) => ({
    alternativeId, name: alternativeId, score: rawOutput.collective_scores[i], rank: i + 1 })),
    collectiveEvaluations: { A: { x: 8, y: 5 }, B: { x: 6, y: 4 }, C: { x: 4, y: 6 } }, plotsGraphic: {}, consensusMeasure: null };
  const issue = { _id: id(1), ownerId: id(2), model: id(3), apiModelKey: "edas", inputContractVersion: 1,
    evaluationStructureKey: "alternativeCriteriaMatrix", apiEndpoint: { path: "/edas" }, active: false,
    currentStage: "finished", consensusPhase: 0, modelParameters: { weights: { x: .6, y: .4 } } };
  const stage = { _id: id(4), executionAttempt: id(5), result: { rawOutput, standardResult,
    modelExecution: { apiModelKey: "edas", structureKey: "alternativeCriteriaMatrix" } } };
  const request = { context: { issue: { id: issue._id }, structure: { key: "alternativeCriteriaMatrix", stage: "alternativeEvaluation" },
    alternatives: ["A","B","C"].map(id => ({ id, name: id })), criteria: ["x","y"].map((id, i) => ({ id, name: id,
      type: i ? "cost" : "benefit", expressionDomain: { typeKey: "numericContinuous" } })) }, modelParameters: issue.modelParameters };
  const attempt = { _id: id(5), modelContext: { apiModelKey: "edas", modelId: issue.model, evaluationStructureKey: "alternativeCriteriaMatrix" },
    request: { method: "POST", apiEndpointPath: "/edas", body: request }, normalizedResult: { ...standardResult, rawOutput },
    application: { resultSnapshot: structuredClone(stage) } };
  return { issue, stage, attempt };
}

describe("EDAS read-only snapshot and access", () => {
  let state, http;
  beforeEach(() => {
    state = fixture();
    vi.spyOn(Issue, "findById").mockImplementation(() => query(state.issue));
    vi.spyOn(Participation, "findOne").mockImplementation(filter => query(filter.expert === id(6) ? { _id: id(7) } : null));
    vi.spyOn(ExitUserIssue, "findOne").mockImplementation(() => query(null));
    vi.spyOn(IssueStageResult, "findOne").mockImplementation(() => query(state.stage));
    vi.spyOn(IssueExecutionAttempt, "findOne").mockImplementation(() => query(state.attempt));
    http = { post: vi.fn(async (_url, { criterionId }) => ({ data: { success: true, data: { version: 1, criterionId,
      alternativeIds: ["A","B","C"], samples: Array.from({ length: 101 }, (_, i) => ({
        weight: i / 100, status: "valid", scores: [1,.7,0], ranks: [1,2,3] })) } } })) };
  });
  it("checks participants and snapshot hashes without modifying the official result", async () => {
    const original = structuredClone(state), base = makeEdasSensitivityBase(state);
    const args = { issueId: state.issue._id, userId: id(6), query: { criterionId: "x", executionAttemptId: id(5), snapshotHash: base.token.snapshotHash } };
    const result = await readEdasWeightSensitivity(args, { httpClient: http, serviceBaseUrl: "http://synthetic.invalid" });
    expect(result.base).toEqual(base.token);
    await expect(readEdasWeightSensitivity({ ...args, userId: id(8) }, { httpClient: http })).rejects.toMatchObject({ statusCode: 403 });
    await expect(readEdasWeightSensitivity({ ...args, query: { ...args.query, snapshotHash: "0".repeat(64) } }, { httpClient: http }))
      .rejects.toMatchObject({ statusCode: 409 });
    await expect(readEdasWeightSensitivity({ ...args, query: { ...args.query, scores: [] } }, { httpClient: http }))
      .rejects.toMatchObject({ statusCode: 400 });
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(state).toEqual(original);
  });
  it("rejects a changed applied snapshot before contacting the service", async () => {
    state.attempt.application.resultSnapshot.result.rawOutput.edasRanking.ranks[0] = 2;
    await expect(readEdasWeightSensitivity({ issueId: state.issue._id, userId: state.issue.ownerId,
      query: { criterionId: "x", executionAttemptId: id(5) } }, { httpClient: http })).rejects.toMatchObject({ statusCode: 409 });
    expect(http.post).not.toHaveBeenCalled();
  });
});
