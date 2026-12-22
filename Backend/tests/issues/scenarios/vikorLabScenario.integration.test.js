import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import fixture from "../experimentalLab/fixtures/vikor-strategy.json";
import weightFixture from "../experimentalLab/fixtures/vikor-weights.json";
import { Issue } from "../../../models/Issues.js";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { IssueScenario } from "../../../models/IssueScenarios.js";
import { IssueLabSliderGrid } from "../../../models/IssueLabSliderGrids.js";
import { Participation } from "../../../models/Participations.js";
import { readVikorStrategyLab, previewVikorStrategy, readVikorWeightSensitivity, readVikorWeightsLab, previewVikorWeights } from "../../../modules/issues/experimentalLab/vikorStrategyService.js";
import { createVikorLabIssueScenario } from "../../../modules/issues/scenarios/createLabIssueScenario.js";
import { removeIssueScenario } from "../../../modules/issues/scenarios/removeIssueScenario.js";
import { tryPrepareSliderGrids } from "../../../modules/issues/experimentalLab/prepareSliderGrids.js";
import { buildScenarioCompatibilityMetadata } from "../../../modules/issues/scenarios/validateScenarioModelCompatibility.js";
import { serializeScenarios } from "../../../modules/issues/finished/finishedPayload/serializers/serializeScenarios.js";
import { createConfirmedUser, createIssueFixture, createIssueModel } from "../../setup/fixtures.js";
import { setupMongoDbTestHooks } from "../../setup/database.js";

setupMongoDbTestHooks();
const clone = (x) => structuredClone(x);

async function setup(version = 1, { weightsLab = true, duplicateWeights = false } = {}) {
  const owner = await createConfirmedUser();
  const model = await createIssueModel({ apiModelKey: "vikor" });
  const issue = await createIssueFixture({ ownerId: owner._id, modelId: model._id, apiModelKey: "vikor",
    active: false, currentStage: "finished", apiEndpoint: { method: "POST", path: "/vikor" },
    ...(weightsLab ? { enableExperimentalLab: true, experimentalLabCapability: { version: 1, contract: "vikorNumericWeightsV1" } } : {}),
    ...(version === 2 ? { inputContractVersion: 2 } : {}),
    modelParameters: clone(fixture.request.modelParameters) });
  const stageId = new mongoose.Types.ObjectId(), attemptId = new mongoose.Types.ObjectId();
  const request = clone(fixture.request);
  if (duplicateWeights) request.context.weights = clone(request.modelParameters.weights);
  request.context.issue = { id: String(issue._id), ...(version === 2 ? { inputContractVersion: 2 } : {}) };
  if (version === 2) request.context.criteria.forEach((c) => { c.evaluationMode = "expert"; });
  const standard = clone(fixture.result);
  const raw = standard.rawOutput;
  const stage = await IssueStageResult.create({ _id: stageId, issue: issue._id, stage: "alternativeEvaluation",
    consensusPhase: 0, executionAttempt: attemptId, result: { standardResult: {
      rankedAlternatives: standard.rankedAlternatives, collectiveEvaluations: standard.collectiveEvaluations,
      plotsGraphic: standard.plotsGraphic, consensusMeasure: standard.consensusMeasure },
      modelExecution: { apiModelKey: "vikor", structureKey: "alternativeCriteriaMatrix" }, rawOutput: raw } });
  await IssueExecutionAttempt.create({ _id: attemptId, issue: issue._id, scope: "issueStage",
    actorType: "user", actorUser: owner._id, correlationId: randomUUID(), evaluationStage: "alternativeEvaluation",
    issueStage: "alternativeEvaluation", consensusPhase: 0,
    modelContext: { modelId: model._id, apiModelKey: "vikor", apiEndpointPath: "/vikor", evaluationStructureKey: "alternativeCriteriaMatrix" },
    request: { method: "POST", apiEndpointPath: "/vikor", body: request }, status: "succeeded", startedAt: new Date(), completedAt: new Date(),
    normalizedResult: standard, application: { status: "applied", entityType: "stageResult",
      entityId: stageId, completedAt: new Date(), resultSnapshot: stage.toObject() } });
  const httpClient = { post: vi.fn(async (url, payload) => ({
    status: 200, data: { success: true, data: { version: 1, hash: payload.hash,
      rawOutput: clone(url.endsWith("/weights-scenario") ? weightFixture.rawOutput : fixture.outputs[String(payload.v)]) } },
  })) };
  const auth = { issueId: String(issue._id), userId: String(owner._id) };
  const read = await readVikorStrategyLab(auth);
  const preview = await previewVikorStrategy({ ...auth, body: { base: read.base, input: { v: .75 } },
    dependencies: { httpClient } });
  const body = { targetModelId: String(model._id), scenarioName: "Strategy 75", scenarioDescription: "Synthetic",
    experimentalLab: { version: 2, base: read.base, input: { v: .75 }, hash: preview.hash,
      previewToken: preview.previewToken, requestId: randomUUID() } };
  const generateAnalysis = vi.fn().mockResolvedValue(null);
  return { issue, owner, stageId, attemptId, auth, read, preview, body, httpClient, generateAnalysis };
}
const save = (f, overrides = {}) => createVikorLabIssueScenario({ ...f.auth, body: f.body,
  httpClient: f.httpClient, generateAnalysis: f.generateAnalysis, ...overrides });

describe("VIKOR strategy scenario", () => {
  it("persists anchored native grids separately and reuses them without another calculation", async () => {
    const f = await setup(1, { weightsLab: true });
    const httpClient = { post: vi.fn(async (_url, { variants }) => ({ data: { success: true,
      data: { version: 1, samples: variants.map(({ x }) => ({ x, scores: [.2, .5, .8],
        q: [.8, .5, .2], ranks: [3, 2, 1] })) } } })) };
    const original = await IssueStageResult.findById(f.stageId).lean();
    await tryPrepareSliderGrids({ issue: f.issue, dependencies: { httpClient } });
    const grid = await IssueLabSliderGrid.findOne({ issue: f.issue._id }).lean();
    expect(grid).toMatchObject({ status: "ready", metrics: { points: 404 } });
    expect(grid.curves.strategy.samples).toHaveLength(101);
    expect(grid.curves.criteria).toHaveLength(3);
    expect(httpClient.post).toHaveBeenCalledTimes(4);
    const read = await readVikorWeightsLab(f.auth);
    expect(read.grid.status).toBe("ready");
    const chart = await readVikorWeightSensitivity({ ...f.auth,
      query: { criterionId: "c1", executionAttemptId: String(f.attemptId), snapshotHash: read.base.snapshotHash } }, { httpClient });
    expect(chart).toMatchObject({ source: "precomputed", criterionId: "c1", v: .5 });
    expect(chart.samples).toHaveLength(101);
    expect(httpClient.post).toHaveBeenCalledTimes(4);
    const confirmed = await previewVikorWeights({ ...f.auth, body: { base: read.base,
      input: { v: .85, weights: [.2, .7, .1] } }, dependencies: { httpClient: f.httpClient } });
    expect(confirmed.previewToken).toBeTruthy();
    expect(f.httpClient.post.mock.calls.at(-1)[0]).toMatch(/\/weights-scenario$/);
    expect(await IssueScenario.countDocuments()).toBe(0);
    expect(await IssueStageResult.findById(f.stageId).lean()).toEqual(original);
  });
  it("saves only an actor-confirmed combined vector and preserves every official representation", async () => {
    const f = await setup(2, { weightsLab: true, duplicateWeights: true });
    const expert = await createConfirmedUser();
    await Participation.create({ issue: f.issue._id, expert: expert._id, invitationStatus: "accepted" });
    const original = await IssueExecutionAttempt.findById(f.attemptId).lean();
    const stage = await IssueStageResult.findById(f.stageId).lean();
    const lab = await readVikorWeightsLab(f.auth);
    expect(lab.canSave).toBe(true);
    expect((await readVikorWeightsLab({ ...f.auth, userId: expert._id })).canSave).toBe(true);
    const input = { v: .85, weights: [.2, .7, .1] };
    const preview = (userId) => previewVikorWeights({ ...f.auth, userId,
      body: { base: lab.base, input }, dependencies: { httpClient: f.httpClient } });
    const expertPreview = await preview(expert._id);
    expect(expertPreview.previewToken).toBeTruthy();
    const confirmed = await preview(f.auth.userId);
    expect(confirmed.ranking[0].id).toBe("a2");
    const body = { ...f.body, experimentalLab: { version: 3, base: lab.base, input,
      hash: confirmed.hash, previewToken: confirmed.previewToken, requestId: randomUUID() } };
    await expect(save(f, { body, userId: expert._id })).rejects.toMatchObject({ statusCode: 409 });
    const borrowed = clone(body); borrowed.experimentalLab.input.weights = [.3, .6, .1];
    await expect(save(f, { body: borrowed })).rejects.toMatchObject({ statusCode: 409 });
    const scored = clone(body); scored.experimentalLab.input.scores = [1, 0, 0];
    await expect(save(f, { body: scored })).rejects.toMatchObject({ statusCode: 400 });
    const post = f.httpClient.post.getMockImplementation();
    let release; const wait = new Promise((resolve) => { release = resolve; });
    f.httpClient.post.mockImplementation(async (...args) => { await wait; return post(...args); });
    const first = save(f, { body });
    await vi.waitFor(() => expect(f.httpClient.post).toHaveBeenCalledTimes(4));
    expect(await save(f, { body })).toEqual({ status: "pending" });
    release();
    const saved = await first;
    expect(await save(f, { body })).toEqual(saved);
    await expect(save(f, { body: { ...body, scenarioName: "Changed" } })).rejects.toMatchObject({ statusCode: 409 });
    const scenario = await IssueScenario.findById(saved.scenarioId).lean();
    const phase = scenario.phaseResults[0];
    const weights = { c0: .2, c1: .7, c2: .1 };
    expect(scenario.config.parameterOverrides).toMatchObject({ v: .85, weights });
    expect(phase.requestSnapshot).toMatchObject({ modelParameters: { v: .85, weights }, context: { weights } });
    expect(phase.result.rawOutput).toMatchObject({ v: .85, weights_used: [.2, .7, .1] });
    expect(phase.provenance).toMatchObject({ version: 3, hash: confirmed.hash });
    expect(await IssueExecutionAttempt.findById(f.attemptId).lean()).toEqual(original);
    expect(await IssueStageResult.findById(f.stageId).lean()).toEqual(stage);
    expect(await IssueScenario.countDocuments()).toBe(1);
    const expertBody = clone(body);
    expertBody.experimentalLab.previewToken = expertPreview.previewToken;
    const expertSave = await save(f, { body: expertBody, userId: expert._id });
    expect(expertSave.scenarioId).not.toBe(saved.scenarioId);
    expect(await IssueScenario.findById(expertSave.scenarioId).lean()).toMatchObject({ createdBy: expert._id });
    await Issue.updateOne({ _id: f.issue._id }, { $set: { enableExperimentalLab: false } });
    await expect(preview(f.auth.userId)).rejects.toMatchObject({ statusCode: 409 });
    await expect(readVikorStrategyLab(f.auth)).rejects.toMatchObject({ statusCode: 409 });
  });
  it("reads only the exact official snapshot for participants without saving or changing history", async () => {
    const f = await setup(), expert = await createConfirmedUser(), stranger = await createConfirmedUser();
    await Participation.create({ issue: f.issue._id, expert: expert._id, invitationStatus: "accepted" });
    const before = await IssueStageResult.findById(f.stageId).lean();
    const attempt = await IssueExecutionAttempt.findById(f.attemptId).lean();
    const query = { criterionId: "c1", executionAttemptId: String(f.attemptId), snapshotHash: f.read.base.snapshotHash };
    const client = { post: vi.fn(async (_url, { evidence, criterionId }) => {
      const official = evidence.official;
      const q = new Map(official.flow_q.map(([i, value]) => [i - 1, value]));
      return { data: { success: true, data: { version: 1, criterionId, v: official.v,
        samples: [...new Set([...Array.from({ length: 11 }, (_, i) => i / 10), .35])].sort((a, b) => a - b)
          .map((weight) => ({ weight, scores: [0, 1, 2].map((i) => q.get(i)), ranks: official.vikorRanking.ranks })) } } };
    }) };
    const read = (userId, changes = {}) => readVikorWeightSensitivity({ issueId: f.auth.issueId, userId,
      query: { ...query, ...changes } }, { httpClient: client });
    const result = await read(expert._id);
    expect(result.base).toEqual(f.read.base);
    expect(result.alternativeIds).toEqual(["a0", "a1", "a2"]);
    expect(client.post.mock.calls[0][0]).toMatch(/\/vikor\/weight-sensitivity$/);
    expect(Object.keys(client.post.mock.calls[0][1]).sort()).toEqual(["criterionId", "evidence"]);
    await expect(read(stranger._id)).rejects.toMatchObject({ statusCode: 403 });
    await expect(read(expert._id, { scores: [1, 0, 0] })).rejects.toMatchObject({ statusCode: 400 });
    await expect(read(expert._id, { criterionId: "unknown" })).rejects.toMatchObject({ statusCode: 400 });
    await expect(read(expert._id, { executionAttemptId: "0".repeat(24) })).rejects.toMatchObject({ statusCode: 409 });
    await expect(read(expert._id, { snapshotHash: "0".repeat(64) })).rejects.toMatchObject({ statusCode: 409 });
    expect((await readVikorStrategyLab({ ...f.auth, userId: expert._id })).base).toEqual(f.read.base);
    expect(client.post).toHaveBeenCalledOnce();
    expect(await IssueStageResult.findById(f.stageId).lean()).toEqual(before);
    expect(await IssueExecutionAttempt.findById(f.attemptId).lean()).toEqual(attempt);
    expect(await IssueScenario.countDocuments()).toBe(0);
    await IssueExecutionAttempt.updateOne({ _id: f.attemptId }, { $set: { "application.status": "pending" } });
    await expect(read(expert._id)).rejects.toMatchObject({ statusCode: 409 });
  });

  it("allows read-only sensitivity with Lab off while preserving Lab guards", async () => {
    const f = await setup();
    await Issue.updateOne({ _id: f.issue._id }, { $set: { enableExperimentalLab: false } });
    const before = await IssueStageResult.findById(f.stageId).lean();
    const q = new Map(fixture.result.rawOutput.flow_q.map(([i, value]) => [i-1, value]));
    const client = { post: vi.fn(async () => ({ data: { success: true, data: {
      version: 1, criterionId: "c1", v: .5,
      samples: [...new Set([...Array.from({ length: 11 }, (_, i) => i/10), .35])].sort((a,b) => a-b)
        .map(weight => ({ weight, scores: [0,1,2].map(i => q.get(i)), ranks: fixture.result.rawOutput.vikorRanking.ranks }))
    } } })) };
    const query = { criterionId: "c1", executionAttemptId: String(f.attemptId), snapshotHash: f.read.base.snapshotHash };
    await expect(readVikorWeightSensitivity({ ...f.auth, query }, { httpClient: client })).resolves.toMatchObject({ v: .5 });
    await expect(readVikorStrategyLab(f.auth)).rejects.toMatchObject({ statusCode: 409 });
    await expect(readVikorWeightSensitivity({ ...f.auth, query: { ...query, snapshotHash: "0".repeat(64) } },
      { httpClient: client })).rejects.toMatchObject({ statusCode: 409 });
    expect(client.post).toHaveBeenCalledOnce();
    expect(await IssueStageResult.findById(f.stageId).lean()).toEqual(before);
    expect(await IssueLabSliderGrid.countDocuments()).toBe(0);
    expect(await IssueScenario.countDocuments()).toBe(0);
  });

  it("rejects malformed or inconsistent native sensitivity evidence", async () => {
    const f = await setup();
    const query = { criterionId: "c1", executionAttemptId: String(f.attemptId) };
    const httpClient = { post: vi.fn().mockResolvedValue({ data: { success: true, data: {
      version: 1, criterionId: "c1", v: .5, samples: [{ weight: .35, scores: [1, 0, 0], ranks: [1, 2, 3] }],
    } } }) };
    await expect(readVikorWeightSensitivity({ ...f.auth, query }, { httpClient }))
      .rejects.toMatchObject({ statusCode: 503, code: "LAB_EVIDENCE_INVALID" });
    expect(await IssueScenario.countDocuments()).toBe(0);
  });
  it.each([1, 2])("saves numeric v%i without altering the official execution and exposes comparison data", async (version) => {
    const f = await setup(version);
    const stage = await IssueStageResult.findById(f.stageId).lean();
    const official = await IssueExecutionAttempt.findById(f.attemptId).lean();
    const issue = await Issue.findById(f.issue._id).lean();
    const first = await save(f);
    expect(first.status).toBe("ready");
    expect(await save(f)).toEqual(first);
    expect(f.httpClient.post).toHaveBeenCalledTimes(2); // preview and one tracked calculation
    expect(f.httpClient.post.mock.calls[1][0]).toMatch(/\/experimental-lab\/vikor\/scenario$/);
    expect(f.httpClient.post.mock.calls[1][1].evidence.base.weights).toEqual([.325, .35, .325]);
    const scenario = await IssueScenario.findById(first.scenarioId).populate("createdBy", "name email")
      .populate("targetModel", "name").lean();
    const serialized = serializeScenarios({ scenarios: [scenario] })[0];
    expect(serialized.config).toMatchObject({ parameterOverrides: { v: .75, weights: fixture.request.modelParameters.weights },
      experimentalLab: { version: 2, v: .75, hash: f.preview.hash } });
    expect(serialized.phaseResults[0].rawOutput).toMatchObject({ v: .75, solution: fixture.outputs["0.75"].solution,
      vikorRanking: fixture.outputs["0.75"].vikorRanking });
    const attempt = await IssueExecutionAttempt.findById(scenario.phaseResults[0].execution.attemptId).lean();
    expect(attempt).toMatchObject({ scope: "scenario", status: "succeeded", application: { status: "applied", entityType: "scenario" },
      request: { executionInput: { modelParameters: { v: .75 } } } });
    expect(await IssueStageResult.findById(f.stageId).lean()).toEqual(stage);
    expect(await IssueExecutionAttempt.findById(f.attemptId).lean()).toEqual(official);
    expect(await Issue.findById(f.issue._id).lean()).toEqual(issue);
    expect(f.generateAnalysis).toHaveBeenCalledOnce();
  });

  it("requires issue access, a finished VIKOR issue and an applied exact official attempt", async () => {
    const f = await setup(), stranger = await createConfirmedUser(), expert = await createConfirmedUser();
    await Participation.create({ issue: f.issue._id, expert: expert._id, invitationStatus: "accepted" });
    await expect(readVikorStrategyLab({ ...f.auth, userId: stranger._id })).rejects.toMatchObject({ statusCode: 403 });
    await expect(save(f, { userId: stranger._id })).rejects.toMatchObject({ statusCode: 403 });
    expect((await readVikorStrategyLab({ ...f.auth, userId: expert._id })).base).toEqual(f.read.base);
    await expect(save(f, { userId: expert._id })).rejects.toMatchObject({ statusCode: 409 });
    await Issue.updateOne({ _id: f.issue._id }, { $set: { active: true } });
    await expect(save(f)).rejects.toMatchObject({ statusCode: 409 });
    await Issue.updateOne({ _id: f.issue._id }, { $set: { active: false, apiModelKey: "topsis" } });
    await expect(save(f)).rejects.toMatchObject({ statusCode: 409 });
    await Issue.updateOne({ _id: f.issue._id }, { $set: { apiModelKey: "vikor" } });
    await IssueExecutionAttempt.updateOne({ _id: f.attemptId }, { $set: { "application.status": "pending" } });
    await expect(save(f)).rejects.toMatchObject({ statusCode: 409 });
    expect(await IssueScenario.countDocuments()).toBe(0);
  });

  it("denies every preview and save when opt-in or the explicit capability is missing", async () => {
    const f = await setup();
    for (const change of [{ enableExperimentalLab: false }, { enableExperimentalLab: true, experimentalLabCapability: null },
      { enableExperimentalLab: true, experimentalLabCapability: { version: 1, contract: "topsisNumericWeightsV1" } }]) {
      await Issue.updateOne({ _id: f.issue._id }, { $set: change });
      await expect(readVikorStrategyLab(f.auth)).rejects.toMatchObject({ statusCode: 409 });
      await expect(previewVikorStrategy({ ...f.auth, body: { base: f.read.base, input: { v: .75 } },
        dependencies: { httpClient: f.httpClient } })).rejects.toMatchObject({ statusCode: 409 });
      await expect(save(f)).rejects.toMatchObject({ statusCode: 409 });
    }
    expect(await IssueScenario.countDocuments()).toBe(0);
    expect(f.httpClient.post).toHaveBeenCalledTimes(1);
  });

  it("rejects forged results, v, weights, stale snapshots and changed request payloads", async () => {
    const f = await setup(2);
    const extra = clone(f.body); extra.experimentalLab.scores = [1, 0, 0];
    await expect(save(f, { body: extra })).rejects.toMatchObject({ statusCode: 400 });
    const wrongInput = clone(f.body); wrongInput.experimentalLab.input = { v: .75, weights: [1, 0, 0] };
    await expect(save(f, { body: wrongInput })).rejects.toMatchObject({ statusCode: 400 });
    const wrongV = clone(f.body); wrongV.experimentalLab.input.v = .5;
    await expect(save(f, { body: wrongV })).rejects.toMatchObject({ statusCode: 409 });
    const forged = clone(f.body); forged.experimentalLab.previewToken += "x";
    await expect(save(f, { body: forged })).rejects.toMatchObject({ statusCode: 409 });
    const stale = clone(f.body); stale.experimentalLab.base.snapshotHash = "0".repeat(64);
    await expect(save(f, { body: stale })).rejects.toMatchObject({ statusCode: 409 });
    await Issue.updateOne({ _id: f.issue._id }, { $set: { "modelParameters.v": .25 } });
    await expect(save(f)).rejects.toMatchObject({ statusCode: 409 });
    await Issue.updateOne({ _id: f.issue._id }, { $set: { "modelParameters.v": .5 } });
    await IssueStageResult.updateOne({ _id: f.stageId }, { $set: { "result.rawOutput.weights_used": [.5, .25, .25] } });
    await expect(save(f)).rejects.toMatchObject({ statusCode: 409 });
    await IssueStageResult.updateOne({ _id: f.stageId }, { $set: { "result.rawOutput.weights_used": [.325, .35, .325] } });
    const saved = await save(f);
    const changed = clone(f.body); changed.scenarioName = "Changed";
    await expect(save(f, { body: changed })).rejects.toMatchObject({ statusCode: 409 });
    expect(await IssueScenario.countDocuments()).toBe(1);
    expect(saved.status).toBe("ready");
  });

  it.each([0, .5, 1])("saves the native strategy endpoint v=%s", async (v) => {
    const f = await setup();
    const preview = await previewVikorStrategy({ ...f.auth, body: { base: f.read.base, input: { v } },
      dependencies: { httpClient: f.httpClient } });
    const body = clone(f.body);
    body.experimentalLab.input.v = v;
    body.experimentalLab.hash = preview.hash;
    body.experimentalLab.previewToken = preview.previewToken;
    const saved = await save(f, { body });
    const scenario = await IssueScenario.findById(saved.scenarioId).lean();
    expect(scenario.phaseResults[0].result.rawOutput).toMatchObject({
      v, weights_used: [.325, .35, .325], vikorRanking: fixture.outputs[String(v)].vikorRanking,
      solution: fixture.outputs[String(v)].solution,
    });
  });

  it("rejects a changed source snapshot and a calculation that differs from the preview", async () => {
    const f = await setup();
    await IssueExecutionAttempt.updateOne({ _id: f.attemptId }, { $set: { "request.apiEndpointPath": "/topsis" } });
    await expect(save(f)).rejects.toMatchObject({ statusCode: 409 });
    await IssueExecutionAttempt.updateOne({ _id: f.attemptId }, { $set: { "request.apiEndpointPath": "/vikor" } });
    const post = f.httpClient.post.getMockImplementation();
    f.httpClient.post.mockImplementation(async (...args) => {
      const result = await post(...args);
      result.data.data.rawOutput.solution = [];
      return result;
    });
    await expect(save(f)).rejects.toMatchObject({ code: "LAB_PREVIEW_STALE" });
    await expect(save(f)).rejects.toMatchObject({ code: "LAB_SCENARIO_RESTART" });
    expect(await IssueScenario.countDocuments()).toBe(0);
  });

  it("fences concurrent saves and permits retry of the same request", async () => {
    const f = await setup();
    const post = f.httpClient.post.getMockImplementation();
    let release; const wait = new Promise((resolve) => { release = resolve; });
    f.httpClient.post.mockImplementation(async (...args) => { await wait; return post(...args); });
    const first = save(f);
    await vi.waitFor(() => expect(f.httpClient.post).toHaveBeenCalledTimes(2));
    expect(await save(f)).toEqual({ status: "pending" });
    release();
    const result = await first;
    expect(await save(f)).toEqual(result);
    expect(await IssueScenario.countDocuments()).toBe(1);
    expect(f.httpClient.post).toHaveBeenCalledTimes(2);
    await removeIssueScenario({ scenarioId: result.scenarioId, userId: f.auth.userId });
    await expect(save(f)).rejects.toMatchObject({ code: "LAB_SCENARIO_RESTART" });
    expect(await IssueScenario.countDocuments()).toBe(0);
  });

  it("keeps the ordinary v2 scenario guard closed", () => {
    expect(buildScenarioCompatibilityMetadata({ issue: { inputContractVersion: 2 },
      targetModel: { apiModelKey: "vikor" }, issueDomainSnapshots: [] }).compatible).toBe(false);
  });
});
