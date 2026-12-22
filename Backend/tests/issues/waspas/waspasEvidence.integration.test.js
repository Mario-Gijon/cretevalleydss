import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import axios from "axios";
import request from "supertest";
import app from "../../../app.js";
import { User } from "../../../models/Users.js";
import { createAuthenticatedSession } from "../../../services/authSession.service.js";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { IssueScenario } from "../../../models/IssueScenarios.js";
import { Participation } from "../../../models/Participations.js";
import { buildIssueModelExecutionResult } from "../../../modules/issues/modelExecution/buildIssueModelExecutionResult.js";
import { executeScenarioModel } from "../../../modules/issues/modelExecution/executeScenarioModel.js";
import { isValidWaspasRankingEvidence } from "../../../modules/issues/modelExecution/validateWaspasRankingEvidence.js";
import { makeWaspasSensitivityBase, readWaspasWeightSensitivity } from "../../../modules/issues/waspas/waspasSensitivity.js";
import { scoreWithinNumericScale } from "../../../modules/issues/shared/numericWeightSensitivity.js";
import { buildScenarioCompatibilityMetadata } from "../../../modules/issues/scenarios/validateScenarioModelCompatibility.js";
import { prepareWaspasGrid } from "../../../modules/issues/experimentalLab/waspasExperiments.js";
import { IssueLabSliderGrid } from "../../../models/IssueLabSliderGrids.js";
import { createConfirmedUser, createIssueFixture, createIssueModel } from "../../setup/fixtures.js";
import { setupMongoDbTestHooks } from "../../setup/database.js";

setupMongoDbTestHooks();
const fixture = (name = "numericFixture") => JSON.parse(readFileSync(new URL("./"+name+".json", import.meta.url), "utf8"));
const build = (result) => buildIssueModelExecutionResult({ issue: { apiModelKey: "waspas", inputContractVersion: 1,
  apiEndpoint: { path: "/waspas" } }, result, structureKey: "alternativeCriteriaMatrix" });

async function setup() {
  const owner = await createConfirmedUser(), model = await createIssueModel({ apiModelKey: "waspas" });
  const issue = await createIssueFixture({ ownerId: owner._id, modelId: model._id, apiModelKey: "waspas",
    active: false, currentStage: "finished", apiEndpoint: { method: "POST", path: "/waspas" },
    modelParameters: { weights: { x: .6, y: .4 }, lambda: .5 } });
  const stageId = new mongoose.Types.ObjectId(), attemptId = new mongoose.Types.ObjectId(), result = fixture();
  const request = { context: { issue: { id: String(issue._id) },
    structure: { key: "alternativeCriteriaMatrix", stage: "alternativeEvaluation" },
    alternatives: ["A","B","C"].map((id) => ({ id, name: id })),
    criteria: ["x","y"].map((id,i) => ({ id, name: id, type: i ? "cost" : "benefit",
      expressionDomain: { typeKey: "numericContinuous" } })) }, modelParameters: { weights: { x: .6, y: .4 }, lambda: .5 } };
  const standardResult = { rankedAlternatives: result.rankedAlternatives, collectiveEvaluations: result.collectiveEvaluations,
    plotsGraphic: {}, consensusMeasure: null };
  const stage = await IssueStageResult.create({ _id: stageId, issue: issue._id, stage: "alternativeEvaluation",
    consensusPhase: 0, executionAttempt: attemptId, result: { standardResult,
      modelExecution: { apiModelKey: "waspas", structureKey: "alternativeCriteriaMatrix" }, rawOutput: result.rawOutput } });
  await IssueExecutionAttempt.create({ _id: attemptId, issue: issue._id, scope: "issueStage",
    actorType: "user", actorUser: owner._id, correlationId: randomUUID(), evaluationStage: "alternativeEvaluation",
    issueStage: "alternativeEvaluation", consensusPhase: 0,
    modelContext: { modelId: model._id, apiModelKey: "waspas", apiEndpointPath: "/waspas", evaluationStructureKey: "alternativeCriteriaMatrix" },
    request: { method: "POST", apiEndpointPath: "/waspas", body: request }, status: "succeeded",
    startedAt: new Date(), completedAt: new Date(), normalizedResult: result,
    application: { status: "applied", entityType: "stageResult", entityId: stageId, resultSnapshot: stage.toObject() } });
  return { issue, stageId, attemptId, auth: { issueId: String(issue._id), userId: String(owner._id) } };
}

describe("WASPAS native evidence", () => {
  it("keeps unit scales strict and checks the retained WASPAS weight and balance", () => {
    const e = { weights: [.4,.6], lambda: 1, exactMatrix: [["1/1","7/1"],["2/1","7/1"]] };
    expect(scoreWithinNumericScale("aras", e, 0, .4, 1.1)).toBe(false);
    expect(scoreWithinNumericScale("edas", e, 0, .4, 1.1)).toBe(false);
    expect(scoreWithinNumericScale("waspas", e, 0, .4, .4)).toBe(true);
    expect(scoreWithinNumericScale("waspas", e, 0, .4, .8)).toBe(true);
    expect(scoreWithinNumericScale("waspas", e, 0, .4, 1)).toBe(false);
    expect(scoreWithinNumericScale("waspas", { ...e, lambda: 0 }, 0, .4, 1.2)).toBe(true);
    expect(scoreWithinNumericScale("waspas", e, 0, 0, 1)).toBe(true);
  });
  it("validates components, variant, tied ranks and neutral results", () => {
    const original = fixture();
    expect(isValidWaspasRankingEvidence(original)).toBe(true);
    for (const change of [(r) => { r.rawOutput.waspasRanking.variant = "classic"; },
      (r) => { r.rawOutput.waspasRanking.scoreDecimals[0] = "0"; },
      (r) => { r.rawOutput.waspasComponents.wpm[0] = 0; },
      (r) => { r.rawOutput.waspasComponents.exactNormalizedMatrix[0][0] = "1/1"; },
      (r) => { r.rawOutput.collective_matrix[0][0] = 4; },
      (r) => { r.rawOutput.lambda = 0; }, (r) => { r.rawOutput.waspasRanking.ranks[0] = 3; }]) {
      const bad = fixture(); change(bad);
      expect(isValidWaspasRankingEvidence(bad)).toBe(false);
      expect(() => build(bad)).toThrow(/Invalid WASPAS/);
    }
    const edges = fixture("edgeFixtures");
    expect(isValidWaspasRankingEvidence(edges.tied)).toBe(true);
    expect(isValidWaspasRankingEvidence(edges.flat)).toBe(true);
    expect(build(edges.tied).rankedAlternatives.map((r) => r.rank)).toEqual([1,1,3]);
    expect(build(edges.flat).rankedAlternatives.map((r) => r.rank)).toEqual([1,1,1]);
    delete original.rawOutput.waspasRanking;
    expect(build(original).rankedAlternatives).toEqual(original.rankedAlternatives);
  });
  it("persists native evidence in ordinary v1 scenarios without altering the base", async () => {
    const result = fixture(), built = build(result);
    const stage = await IssueStageResult.create({ issue: new mongoose.Types.ObjectId(), stage: "alternativeEvaluation",
      result: { standardResult: built, modelExecution: built.modelExecution, rawOutput: built.rawOutput } });
    expect((await IssueStageResult.findById(stage._id).lean()).result.rawOutput.waspasRanking).toEqual(result.rawOutput.waspasRanking);
    const run = await executeScenarioModel({ requestPayload: {}, targetRuntimeSnapshot: { targetApiModelKey: "waspas",
      targetApiEndpoint: { path: "/waspas" }, targetEvaluationStructureKey: "alternativeCriteriaMatrix" },
      decisionModelsServiceBaseUrl: "http://isolated.invalid", httpClient: { post: async () => ({ status: 200, data: { success: true, data: result } }) },
      executionAttemptInput: { issue: null, scope: "issueCreation", actorType: "system", correlationId: randomUUID(),
        evaluationStage: "alternativeEvaluation", modelContext: { apiModelKey: "waspas", apiEndpointPath: "/waspas" } } });
    expect(run.standardResult.rankedAlternatives).toEqual(result.rankedAlternatives);
    expect((await IssueExecutionAttempt.findById(run.executionAttempt._id).lean()).normalizedResult.rawOutput.waspasRanking.version).toBe(1);
    expect(buildScenarioCompatibilityMetadata({ issue: { model: "topsis", inputContractVersion: 1,
      evaluationStructureKey: "alternativeCriteriaMatrix", isConsensus: false }, targetModel: {
      _id: "waspas", evaluationStructureKey: "alternativeCriteriaMatrix", supportsConsensus: false,
      supportedExpressionDomains: [{ typeKey: "numericContinuous" }] },
      issueDomainSnapshots: [{ _id: "x", typeKey: "numericContinuous" }] }).compatible).toBe(true);
    expect(await IssueScenario.countDocuments()).toBe(0);
  });
  it("binds read-only sensitivity to the authorized applied snapshot and validates its scale", async () => {
    const f = await setup(), expert = await createConfirmedUser(), stranger = await createConfirmedUser();
    await Participation.create({ issue: f.issue._id, expert: expert._id, invitationStatus: "accepted" });
    const stage = await IssueStageResult.findById(f.stageId).lean(), attempt = await IssueExecutionAttempt.findById(f.attemptId).lean();
    const base = makeWaspasSensitivityBase({ issue: f.issue.toObject(), stage, attempt });
    const scores = fixture().rawOutput.collective_scores;
    const client = { post: vi.fn(async (_url, { criterionId }) => ({ data: { success: true, data: {
      version: 1, criterionId, alternativeIds: ["A","B","C"],
      samples: Array.from({ length: 101 }, (_,i) => ({ weight: i/100, status: "valid", scores,
        ranks: fixture().rawOutput.waspasRanking.ranks })) } } })) };
    const query = { criterionId: "x", executionAttemptId: String(f.attemptId), snapshotHash: base.token.snapshotHash };
    expect((await readWaspasWeightSensitivity({ ...f.auth, userId: expert._id, query }, { httpClient: client })).samples).toHaveLength(101);
    await expect(readWaspasWeightSensitivity({ ...f.auth, userId: stranger._id, query }, { httpClient: client })).rejects.toMatchObject({ statusCode: 403 });
    await expect(readWaspasWeightSensitivity({ ...f.auth, query: { ...query, snapshotHash: "0".repeat(64) } }, { httpClient: client })).rejects.toMatchObject({ statusCode: 409 });
    await expect(readWaspasWeightSensitivity({ ...f.auth, query: { ...query, scores: "[1]" } }, { httpClient: client })).rejects.toMatchObject({ statusCode: 400 });
    expect(() => makeWaspasSensitivityBase({ issue: f.issue.toObject(), stage, attempt: { ...attempt, request: {
      ...attempt.request, body: { ...attempt.request.body, modelParameters: { weights: { x: .6, y: .4 }, lambda: 1 } } } } })).toThrow();
    const bad = { post: async (...args) => { const r = await client.post(...args); r.data.data.samples[0].scores = [2.01,2,2]; return r; } };
    await expect(readWaspasWeightSensitivity({ ...f.auth, query }, { httpClient: bad })).rejects.toMatchObject({ statusCode: 503 });
    expect(await IssueStageResult.findById(f.stageId).lean()).toEqual(stage);
    expect(await IssueExecutionAttempt.findById(f.attemptId).lean()).toEqual(attempt);
    expect(await IssueScenario.countDocuments()).toBe(0);
  });
  it("serves the authenticated HTTP route with real sessions and a read-only snapshot", async () => {
    const f = await setup(), expert = await createConfirmedUser(), stranger = await createConfirmedUser();
    await Participation.create({ issue: f.issue._id, expert: expert._id, invitationStatus: "accepted" });
    const owner = await User.findById(f.auth.userId);
    const session = (user) => createAuthenticatedSession({ userId: user._id, role: user.role, authVersion: 0 });
    const [ownerSession, expertSession, strangerSession] = await Promise.all([session(owner), session(expert), session(stranger)]);
    const stage = await IssueStageResult.findById(f.stageId).lean(), attempt = await IssueExecutionAttempt.findById(f.attemptId).lean();
    const base = makeWaspasSensitivityBase({ issue: f.issue.toObject(), stage, attempt });
    const e = stage.result.rawOutput.waspasRanking;
    const post = vi.spyOn(axios, "post").mockResolvedValue({ data: { success: true, data: {
      version: 1, criterionId: "x", alternativeIds: e.alternativeIds,
      samples: Array.from({ length: 101 }, (_, i) => ({ weight: i/100, status: "valid",
        scores: stage.result.rawOutput.collective_scores, ranks: e.ranks })),
    } } });
    const path = `/api/issues/finished/${f.auth.issueId}/waspas/weight-sensitivity`;
    const query = { criterionId: "x", executionAttemptId: String(f.attemptId), snapshotHash: base.token.snapshotHash };
    try {
      await request(app).get(path).query(query).expect(401);
      await request(app).get(path).set("Authorization", "Bearer invalid").query(query).expect(401);
      await request(app).get(path).set("Authorization", `Bearer ${strangerSession.accessToken}`).query(query).expect(403);
      expect(post).not.toHaveBeenCalled();
      for (const token of [ownerSession.accessToken, expertSession.accessToken]) {
        const response = await request(app).get(path).set("Authorization", `Bearer ${token}`).query(query).expect(200);
        expect(response.body.data.base).toEqual(base.token);
        expect(response.body.data.samples).toHaveLength(101);
      }
      await request(app).get(path).set("Authorization", `Bearer ${ownerSession.accessToken}`)
        .query({ ...query, snapshotHash: "0".repeat(64) }).expect(409);
      expect(post).toHaveBeenCalledTimes(2);
      expect(await IssueStageResult.findById(f.stageId).lean()).toEqual(stage);
      expect(await IssueExecutionAttempt.findById(f.attemptId).lean()).toEqual(attempt);
      expect(await IssueScenario.countDocuments()).toBe(0);
    } finally { post.mockRestore(); }
  });
  it("previews and confirms only an authorized, current, server-signed WASPAS experiment", async () => {
    const f = await setup(), expert = await createConfirmedUser(), stranger = await createConfirmedUser();
    f.issue.enableExperimentalLab = true;
    f.issue.experimentalLabCapability = { version: 1, contract: "waspasNumericExperimentsV1" };
    await f.issue.save();
    await Participation.create({ issue: f.issue._id, expert: expert._id, invitationStatus: "accepted" });
    const owner = await User.findById(f.auth.userId);
    const session = user => createAuthenticatedSession({ userId: user._id, role: user.role, authVersion: 0 });
    const [a, b, c] = await Promise.all([session(owner), session(expert), session(stranger)]);
    const stage = await IssueStageResult.findById(f.stageId).lean(), attempt = await IssueExecutionAttempt.findById(f.attemptId).lean();
    const e = stage.result.rawOutput.waspasRanking;
    const post = vi.spyOn(axios, "post").mockImplementation(async (_url, { variants }) => ({ data: { success: true,
      data: { version: 1, variants: variants.map(v => ({ hash: v.hash,
        scores: e.scoreDecimals.map(Number), ranks: e.ranks, ranking: stage.result.rawOutput.collective_ranking, status: e.status })) } } }));
    const path = `/api/issues/finished/${f.auth.issueId}/experimental-lab/waspas`;
    const auth = token => `Bearer ${token}`;
    try {
      await request(app).get(path).expect(401);
      await request(app).get(path).set("Authorization", auth(c.accessToken)).expect(403);
      const read = await request(app).get(path).set("Authorization", auth(a.accessToken)).expect(200);
      await request(app).get(path).set("Authorization", auth(b.accessToken)).expect(200);
      const base = read.body.data.base, input = { lambda: .5, weights: { weights: [
        { criterionId: "x", weight: .6 }, { criterionId: "y", weight: .4 }] } };
      await request(app).post(path + "/preview").set("Authorization", auth(a.accessToken))
        .send({ base: { ...base, snapshotHash: "0".repeat(64) }, input }).expect(409);
      const preview = await request(app).post(path + "/preview").set("Authorization", auth(a.accessToken)).send({ base, input }).expect(200);
      const { hash, previewToken } = preview.body.data;
      const body = { base, input, hash, previewToken };
      await request(app).post(path + "/confirm").set("Authorization", auth(b.accessToken)).send(body).expect(409);
      await request(app).post(path + "/confirm").set("Authorization", auth(a.accessToken)).send({ ...body, previewToken: "invalid" }).expect(409);
      const confirmed = await request(app).post(path + "/confirm").set("Authorization", auth(a.accessToken)).send(body).expect(200);
      expect(confirmed.body.data).toMatchObject({ hash, confirmed: true, ranks: e.ranks });
      expect(post).toHaveBeenCalledTimes(2);
      expect(await IssueStageResult.findById(f.stageId).lean()).toEqual(stage);
      expect(await IssueExecutionAttempt.findById(f.attemptId).lean()).toEqual(attempt);
      expect(await IssueScenario.countDocuments()).toBe(0);
      expect(await IssueLabSliderGrid.countDocuments()).toBe(0);
    } finally { post.mockRestore(); }
  });
  it("saves actor-confirmed frozen WASPAS results privately, once per request", async () => {
    const f = await setup(), expert = await createConfirmedUser(), stranger = await createConfirmedUser();
    f.issue.enableExperimentalLab = true;
    f.issue.experimentalLabCapability = { version: 1, contract: "waspasNumericExperimentsV1" };
    await f.issue.save();
    await Participation.create({ issue: f.issue._id, expert: expert._id, invitationStatus: "accepted" });
    const owner = await User.findById(f.auth.userId);
    const session = user => createAuthenticatedSession({ userId: user._id, role: user.role, authVersion: 0 });
    const [a, b, c] = await Promise.all([session(owner), session(expert), session(stranger)]);
    const stage = await IssueStageResult.findById(f.stageId).lean();
    const official = await IssueExecutionAttempt.findById(f.attemptId).lean();
    const raw = fixture("scenarioFixture"), e = raw.waspasRanking;
    const post = vi.spyOn(axios, "post").mockImplementation(async (url, payload) => {
      if (url.endsWith("/variants")) {
        const output = payload.variants[0].lambda === .5 ? stage.result.rawOutput : raw, ranking = output.waspasRanking;
        return { data: { success: true, data: { version: 1, variants: [
          { hash: payload.variants[0].hash, scores: output.collective_scores, ranks: ranking.ranks,
            ranking: output.collective_ranking, status: ranking.status },
        ] } } };
      }
      expect(url).toMatch(/\/waspas\/scenario-v1$/);
      expect(payload.variant.weights).toEqual([.25,.75]);
      expect(payload.variant.lambda).toBe(.75);
      await new Promise(resolve => setTimeout(resolve, 40));
      return { data: { success: true, data: { version: 1, hash: payload.variant.hash, rawOutput: raw } } };
    });
    const root = `/api/issues/finished/${f.auth.issueId}/experimental-lab/waspas`;
    const auth = token => `Bearer ${token}`;
    const send = (path, token, body) => request(app).post(root + path).set("Authorization", auth(token)).send(body);
    const input = { lambda: .75, weights: { weights: [{ criterionId: "x", weight: .25 }, { criterionId: "y", weight: .75 }] } };
    try {
      const read = await request(app).get(root).set("Authorization", auth(a.accessToken)).expect(200);
      const base = read.body.data.base;
      const preview = await send("/preview", a.accessToken, { base, input }).expect(200);
      const { hash, previewToken } = preview.body.data;
      const confirmed = await send("/confirm", a.accessToken, { base, input, hash, previewToken }).expect(200);
      const confirmationToken = confirmed.body.data.confirmationToken;
      const body = { targetModelId: base.modelId, scenarioName: "Synthetic scenario", scenarioDescription: "Test",
        waspasScenario: { version: 1, base, input, hash, confirmationToken, requestId: randomUUID() } };
      await request(app).post(root + "/scenario").send(body).expect(401);
      await send("/scenario", b.accessToken, body).expect(409);
      await send("/scenario", c.accessToken, body).expect(403);
      await send("/scenario", a.accessToken, { ...body, scores: [1,2,3] }).expect(400);
      await send("/scenario", a.accessToken, { ...body, waspasScenario: { ...body.waspasScenario, confirmationToken: previewToken } }).expect(409);
      await send("/scenario", a.accessToken, { ...body, waspasScenario: { ...body.waspasScenario,
        base: { ...base, snapshotHash: "0".repeat(64) } } }).expect(409);
      f.issue.enableExperimentalLab = false; await f.issue.save();
      const calls = post.mock.calls.length;
      await send("/scenario", a.accessToken, body).expect(409);
      expect(post).toHaveBeenCalledTimes(calls);
      expect(await IssueScenario.countDocuments()).toBe(0);
      f.issue.enableExperimentalLab = true; await f.issue.save();
      const results = await Promise.all([send("/scenario", a.accessToken, body), send("/scenario", a.accessToken, body)]);
      expect(results.map(r => r.status).every(s => [201,202].includes(s))).toBe(true);
      const ready = results.find(r => r.status === 201);
      expect(ready).toBeTruthy();
      const scenarioId = ready.body.data.scenarioId;
      const retry = await send("/scenario", a.accessToken, body).expect(201);
      expect(retry.body.data.scenarioId).toBe(scenarioId);
      await send("/scenario", a.accessToken, { ...body, scenarioName: "Different configuration" }).expect(409);
      const otherInput = { lambda: .5, weights: { weights: [{ criterionId: "x", weight: .6 }, { criterionId: "y", weight: .4 }] } };
      const otherPreview = await send("/preview", a.accessToken, { base, input: otherInput }).expect(200);
      const other = await send("/confirm", a.accessToken, { base, input: otherInput,
        hash: otherPreview.body.data.hash, previewToken: otherPreview.body.data.previewToken }).expect(200);
      await send("/scenario", a.accessToken, { ...body, waspasScenario: { ...body.waspasScenario,
        input: otherInput, hash: other.body.data.hash, confirmationToken: other.body.data.confirmationToken } }).expect(409);
      const scenario = await IssueScenario.findById(scenarioId).lean();
      expect(scenario.config.parameterOverrides).toEqual({ weights: { x: .25, y: .75 }, lambda: .75 });
      expect(scenario.phaseResults[0].requestSnapshot.evaluations).toEqual(official.request.body.evaluations);
      expect(scenario.phaseResults[0].result.rawOutput.expert_weights_used).toEqual([1]);
      expect(scenario.phaseResults[0].result.rawOutput.collective_scores).toEqual(raw.collective_scores);
      expect(await IssueScenario.countDocuments()).toBe(1);
      expect(await IssueExecutionAttempt.countDocuments({ issue: f.issue._id, scope: "scenario" })).toBe(1);
      expect(await IssueStageResult.findById(f.stageId).lean()).toEqual(stage);
      expect(await IssueExecutionAttempt.findById(f.attemptId).lean()).toEqual(official);
      expect(post.mock.calls.filter(([url]) => url.endsWith("/waspas/scenario-v1"))).toHaveLength(1);
      const validPost = post.getMockImplementation();
      post.mockImplementationOnce(async (_url, payload) => {
        const corrupted = structuredClone(raw);
        corrupted.waspasRanking.exactMatrix[0][0] = "999/1";
        return { data: { success: true, data: { version: 1, hash: payload.variant.hash, rawOutput: corrupted } } };
      });
      await send("/scenario", a.accessToken, { ...body, waspasScenario: { ...body.waspasScenario, requestId: randomUUID() } }).expect(503);
      expect(await IssueScenario.countDocuments()).toBe(1);
      expect(await IssueExecutionAttempt.countDocuments({ issue: f.issue._id, scope: "scenario", status: "failed" })).toBe(1);
      post.mockImplementation(validPost);
      const expertPreview = await send("/preview", b.accessToken, { base, input }).expect(200);
      const expertConfirmed = await send("/confirm", b.accessToken, { base, input, hash,
        previewToken: expertPreview.body.data.previewToken }).expect(200);
      const expertSaved = await send("/scenario", b.accessToken, { ...body, waspasScenario: {
        ...body.waspasScenario, confirmationToken: expertConfirmed.body.data.confirmationToken,
      } }).expect(201);
      expect(expertSaved.body.data.scenarioId).not.toBe(scenarioId);
      expect(await IssueScenario.findById(expertSaved.body.data.scenarioId).lean()).toMatchObject({ createdBy: expert._id });
      await send("/scenario", b.accessToken, { ...body, waspasScenario: {
        ...body.waspasScenario, confirmationToken: expertConfirmed.body.data.confirmationToken,
      } }).expect(201);
      await request(app).delete(`/api/issues/scenarios/${scenarioId}`).set("Authorization", auth(a.accessToken)).expect(200);
      await send("/scenario", a.accessToken, body).expect(409);
      expect(await IssueScenario.findById(expertSaved.body.data.scenarioId)).toBeTruthy();
      await IssueExecutionAttempt.updateOne({ _id: f.attemptId }, { $set: { "request.body.evaluations": [{ weight: .5 }] } });
      await send("/scenario", a.accessToken, body).expect(409);
      expect(await IssueScenario.countDocuments()).toBe(1);
    } finally { post.mockRestore(); }
  });
  it("does no grid work when disabled and records only a derived grid when enabled", async () => {
    const f = await setup();
    const update = vi.spyOn(IssueLabSliderGrid, "updateOne");
    await prepareWaspasGrid(f.issue);
    expect(update).not.toHaveBeenCalled();
    f.issue.enableExperimentalLab = true;
    f.issue.experimentalLabCapability = { version: 1, contract: "waspasNumericExperimentsV1" };
    await f.issue.save();
    const stage = await IssueStageResult.findById(f.stageId).lean(), e = stage.result.rawOutput.waspasRanking;
    const attempt = await IssueExecutionAttempt.findById(f.attemptId).lean();
    const post = vi.fn(async (_url, { variants }) => ({ data: { success: true, data: { version: 1,
      variants: variants.map(v => ({ hash: v.hash, scores: e.scoreDecimals.map(Number), ranks: e.ranks,
        ranking: stage.result.rawOutput.collective_ranking, status: e.status })) } } }));
    try {
      await prepareWaspasGrid(f.issue, { httpClient: { post }, serviceBaseUrl: "http://synthetic.invalid" });
      const grid = await IssueLabSliderGrid.findOne().lean();
      expect(grid.status).toBe("ready");
      expect(grid.metrics.points).toBeGreaterThan(101);
      expect(grid.metrics.elapsedMs).toBeGreaterThanOrEqual(0);
      expect(post.mock.calls.every(([, data]) => data.variants.length <= 64)).toBe(true);
      const calls = post.mock.calls.length;
      await prepareWaspasGrid(f.issue, { httpClient: { post }, serviceBaseUrl: "http://synthetic.invalid" });
      expect(post).toHaveBeenCalledTimes(calls);
      expect(await IssueStageResult.findById(f.stageId).lean()).toEqual(stage);
      expect(await IssueExecutionAttempt.findById(f.attemptId).lean()).toEqual(attempt);
      expect(await IssueScenario.countDocuments()).toBe(0);
    } finally { update.mockRestore(); }
  });
});
