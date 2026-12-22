import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import native from "./fixtures/native.json" with { type: "json" };
import { Issue } from "../../../models/Issues.js";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { IssueScenario } from "../../../models/IssueScenarios.js";
import { Participation } from "../../../models/Participations.js";
import { loadPrivateWeights, previewPrivateWeights, resolvePrivateWeights } from "../../../modules/issues/experimentalLab/privateWeightsService.js";
import { verifySaveConfirmation } from "../../../modules/issues/experimentalLab/saveConfirmationContract.js";
import { createPrivateWeightScenario } from "../../../modules/issues/scenarios/createPrivateWeightScenario.js";
import { getIssueScenariosPayload, getScenarioByIdPayload } from "../../../modules/issues/scenarios/buildScenarioPayloads.js";
import { removeIssueScenario } from "../../../modules/issues/scenarios/removeIssueScenario.js";
import { createConfirmedUser, createIssueFixture, createIssueModel } from "../../setup/fixtures.js";
import { IssueLabSliderGrid } from "../../../models/IssueLabSliderGrids.js";
import { tryPrepareSliderGrids } from "../../../modules/issues/experimentalLab/prepareSliderGrids.js";
import { getPrivateWeightCurve, readPrivateWeightGrid } from "../../../modules/issues/experimentalLab/privateWeightGrid.js";
import { claimPrivateGrid, finishPrivateGrid, privateGridKey } from "../../../modules/issues/experimentalLab/privateGridRepository.js";
import { setupMongoDbTestHooks } from "../../setup/database.js";

setupMongoDbTestHooks();
const clone = v => structuredClone(v);
const full = weights => ({ weights: ["x", "y"].map((criterionId, i) => ({ criterionId, weight: weights[i] })) });

async function setup(modelKey, { version = 1, lab = true, weights = [.6, .4], existingOwner = null } = {}) {
  const [owner, first, second, outsider] = existingOwner
    ? [existingOwner, ...await Promise.all(Array.from({ length: 3 }, () => createConfirmedUser()))]
    : await Promise.all(Array.from({ length: 4 }, () => createConfirmedUser()));
  const model = await createIssueModel({ apiModelKey: modelKey });
  const issue = await createIssueFixture({ ownerId: owner._id, modelId: model._id, apiModelKey: modelKey,
    apiEndpoint: { method: "POST", path: "/" + modelKey }, active: false, currentStage: "finished",
    ...(version === 2 ? { inputContractVersion: 2 } : {}), enableExperimentalLab: lab,
    experimentalLabCapability: { version: 1, contract: modelKey + "NumericWeightsV1" },
    modelParameters: { weights: { x: weights[0], y: weights[1] } } });
  await Participation.create([first, second].map(expert => ({ issue: issue._id, expert: expert._id, invitationStatus: "accepted" })));
  const stageId = new mongoose.Types.ObjectId(), attemptId = new mongoose.Types.ObjectId();
  const standard = clone(native[modelKey][weights.join(",")]), raw = standard.rawOutput;
  const ids = ["A", "B", "C"], matrix = [[8, 5], [6, 4], [4, 6]];
  const criteria = ["x", "y"].map((id, i) => ({ id, name: id, type: i ? "cost" : "benefit",
    expressionDomain: { typeKey: "numericContinuous", definition: { min: 0, max: 10 } } }));
  if (version === 2) {
    Object.assign(criteria[0], { evaluationMode: "objective", objectiveValues: { A: 8, B: 6, C: 4 } });
    criteria[1].evaluationMode = "expert";
  }
  const evaluations = [-1, 1].map((offset, k) => ({ expert: { id: "e" + k, name: "Expert " + k },
    payload: Object.fromEntries(ids.map((id, i) => [id, Object.fromEntries(["x", "y"]
      .flatMap((c, j) => version === 1 || j === 1 ? [[c, matrix[i][j] + offset]] : []))])) }));
  const request = { modelParameters: { weights: { x: weights[0], y: weights[1] } }, evaluations,
    context: { issue: { id: String(issue._id), ...(version === 2 ? { inputContractVersion: 2 } : {}) },
      structure: { key: "alternativeCriteriaMatrix", stage: "alternativeEvaluation" },
      alternatives: ids.map(id => ({ id, name: id })), criteria } };
  const stage = await IssueStageResult.create({ _id: stageId, issue: issue._id, stage: "alternativeEvaluation",
    consensusPhase: 0, executionAttempt: attemptId, result: { rawOutput: raw, standardResult: standard,
      modelExecution: { apiModelKey: modelKey, structureKey: "alternativeCriteriaMatrix" } } });
  await IssueExecutionAttempt.create({ _id: attemptId, issue: issue._id, scope: "issueStage",
    actorType: "user", actorUser: owner._id, correlationId: randomUUID(), evaluationStage: "alternativeEvaluation",
    issueStage: "alternativeEvaluation", consensusPhase: 0,
    modelContext: { modelId: model._id, apiModelKey: modelKey, evaluationStructureKey: "alternativeCriteriaMatrix" },
    request: { method: "POST", apiEndpointPath: "/" + modelKey, body: request }, status: "succeeded",
    startedAt: new Date(), completedAt: new Date(), normalizedResult: standard,
    application: { status: "applied", entityType: "stageResult", entityId: stageId, resultSnapshot: stage.toObject() } });
  const httpClient = { post: vi.fn(async (_url, input) => {
    const w = input.modelParameters.weights, result = native[modelKey][[w.x, w.y].join(",")];
    if (!result) throw new Error("Unsupported synthetic vector");
    return { status: 200, data: { success: true, data: clone(result) } };
  }) };
  return { modelKey, owner, first, second, outsider, model, issue, stageId, attemptId, httpClient,
    auth: { issueId: String(issue._id), userId: String(owner._id) } };
}

async function prepare(f, userId = f.auth.userId, input = full([.8, .2])) {
  const base = await loadPrivateWeights(f.modelKey, { ...f.auth, userId });
  const preview = await previewPrivateWeights(f.modelKey, { ...f.auth, userId,
    body: { base: base.token, input }, httpClient: f.httpClient });
  return { scenarioName: "Private " + f.modelKey, scenarioDescription: "Synthetic",
    experimentalLab: { version: 1, base: base.token, input, hash: preview.hash, requestId: randomUUID(),
      confirmationToken: preview.confirmationToken } };
}
const save = (f, body, userId = f.auth.userId, extra = {}) => createPrivateWeightScenario(f.modelKey, {
  ...f.auth, userId, body, httpClient: f.httpClient, generateAnalysis: vi.fn().mockResolvedValue(null), ...extra,
});

describe.each(["aras", "marcos"])("private %s weights", modelKey => {
  it.each([1, 2])("keeps v%i official evidence unchanged and scenarios private", async version => {
    const f = await setup(modelKey, { version });
    const stage = await IssueStageResult.findById(f.stageId).lean();
    const attempt = await IssueExecutionAttempt.findById(f.attemptId).lean();
    const actors = [f.owner, f.first, f.second], bodies = [];
    for (const actor of actors) bodies.push(await prepare(f, String(actor._id)));
    const ids = [];
    for (const [i, actor] of actors.entries()) {
      const userId = String(actor._id), result = await save(f, bodies[i], userId);
      expect(await save(f, bodies[i], userId)).toEqual(result);
      ids.push(result.scenarioId);
      const scenario = await IssueScenario.findById(result.scenarioId).lean();
      expect(String(scenario.createdBy)).toBe(userId);
      expect(scenario.phaseResults[0].result.rawOutput[modelKey + "Ranking"].weights).toEqual([.8, .2]);
      const execution = await IssueExecutionAttempt.findById(scenario.phaseResults[0].execution.attemptId).lean();
      expect(String(execution.actorUser)).toBe(userId);
      expect(execution.application.status).toBe("applied");
    }
    expect(new Set(ids).size).toBe(3);
    for (const [i, actor] of actors.entries()) {
      const auth = { ...f.auth, userId: actor._id };
      expect((await getIssueScenariosPayload(auth)).scenarios.map(s => s.id)).toEqual([ids[i]]);
      for (const id of ids.filter(id => id !== ids[i])) {
        await expect(getScenarioByIdPayload({ scenarioId: id, userId: actor._id })).rejects.toMatchObject({ statusCode: 404 });
        await expect(removeIssueScenario({ scenarioId: id, userId: actor._id })).rejects.toMatchObject({ statusCode: 404 });
      }
    }
    await expect(getIssueScenariosPayload({ ...f.auth, userId: f.outsider._id })).rejects.toMatchObject({ statusCode: 403 });
    await expect(getScenarioByIdPayload({ scenarioId: ids[0], userId: f.outsider._id })).rejects.toMatchObject({ statusCode: 404 });
    await expect(save(f, bodies[0], String(f.first._id))).rejects.toMatchObject({ code: "LAB_PREVIEW_STALE" });
    await expect(save(f, bodies[0], String(f.outsider._id))).rejects.toMatchObject({ statusCode: 403 });
    expect(await IssueStageResult.findById(f.stageId).lean()).toEqual(stage);
    expect(await IssueExecutionAttempt.findById(f.attemptId).lean()).toEqual(attempt);
    expect(f.httpClient.post.mock.calls.every(([url]) => url.endsWith("/" + modelKey))).toBe(true);
  });

  it("fails closed for OFF, wrong model, invalid capability and altered official inputs", async () => {
    const f = await setup(modelKey, { lab: false });
    await expect(loadPrivateWeights(modelKey, f.auth)).rejects.toMatchObject({ code: "LAB_SCENARIO_UNSUPPORTED" });
    await Issue.updateOne({ _id: f.issue._id }, { enableExperimentalLab: true });
    const body = await prepare(f);
    const other = modelKey === "aras" ? "marcos" : "aras";
    await expect(loadPrivateWeights(other, f.auth)).rejects.toMatchObject({ statusCode: 409 });
    await Issue.updateOne({ _id: f.issue._id }, { experimentalLabCapability: { version: 1, contract: other + "NumericWeightsV1" } });
    await expect(save(f, body)).rejects.toMatchObject({ code: "LAB_SCENARIO_UNSUPPORTED" });
    await Issue.updateOne({ _id: f.issue._id }, { experimentalLabCapability: { version: 1, contract: modelKey + "NumericWeightsV1" },
      "modelParameters.weights.x": .7 });
    await expect(save(f, body)).rejects.toMatchObject({ statusCode: 409 });
    await Issue.updateOne({ _id: f.issue._id }, { "modelParameters.weights.x": .6 });
    await IssueExecutionAttempt.updateOne({ _id: f.attemptId }, { "request.body.evaluations.0.payload.A.x": 2 });
    await expect(loadPrivateWeights(modelKey, f.auth)).rejects.toMatchObject({ statusCode: 409 });
    expect(await IssueScenario.countDocuments()).toBe(0);
  });

  it("rejects crossed proofs, snapshots, vectors, results and client-selected data", async () => {
    const f = await setup(modelKey), body = await prepare(f);
    const base = await loadPrivateWeights(modelKey, f.auth);
    const vector = { hash: body.experimentalLab.hash, weights: [.8, .2] };
    expect(() => verifySaveConfirmation(body.experimentalLab.confirmationToken, { issue: base.issue, base,
      userId: f.owner._id, vector, now: Date.now() + 16 * 60_000 })).toThrow();
    for (const field of ["targetModelId", "url", "scores"]) {
      await expect(save(f, { ...body, [field]: "untrusted" })).rejects.toMatchObject({ code: "LAB_SCENARIO_INVALID" });
    }
    await expect(previewPrivateWeights(modelKey, { ...f.auth,
      body: { base: base.token, input: full([.8, .2]), scores: [1] }, httpClient: f.httpClient })).rejects.toMatchObject({ code: "LAB_INPUT_INVALID" });
    const tampered = clone(body); tampered.experimentalLab.confirmationToken += "x";
    await expect(save(f, tampered)).rejects.toMatchObject({ code: "LAB_PREVIEW_STALE" });
    const changed = clone(body); changed.experimentalLab.input = full([.6, .4]);
    await expect(save(f, changed)).rejects.toMatchObject({ code: "LAB_SCENARIO_CONFLICT" });
    const crossed = clone(body); crossed.experimentalLab.base.snapshotHash = "0".repeat(64);
    await expect(save(f, crossed)).rejects.toMatchObject({ code: "LAB_BASE_STALE" });
    const wrongResult = { post: vi.fn(async () => ({ status: 200, data: { success: true, data: clone(native[modelKey]["0.6,0.4"]) } })) };
    await expect(save(f, body, f.auth.userId, { httpClient: wrongResult })).rejects.toMatchObject({ code: "LAB_EVIDENCE_INVALID" });
    const damaged = clone(native[modelKey]["0.8,0.2"]);
    damaged.rawOutput[modelKey + "Utilities"].exactIdealTotal = "0/1";
    const corrupt = { post: vi.fn(async () => ({ status: 200, data: { success: true, data: damaged } })) };
    await expect(save(f, { ...body, experimentalLab: { ...body.experimentalLab, requestId: randomUUID() } },
      f.auth.userId, { httpClient: corrupt })).rejects.toMatchObject({ code: "LAB_EVIDENCE_INVALID" });
    expect(await IssueScenario.countDocuments()).toBe(0);
  });

  it("rechecks access during execution and converges pending retries", async () => {
    const f = await setup(modelKey), userId = String(f.first._id), body = await prepare(f, userId);
    let started, release;
    const began = new Promise(resolve => { started = resolve; });
    const gate = new Promise(resolve => { release = resolve; });
    const post = f.httpClient.post.getMockImplementation();
    const slow = { post: vi.fn(async (...args) => { started(); await gate; return post(...args); }) };
    const saving = save(f, body, userId, { httpClient: slow });
    await began;
    expect(await save(f, body, userId)).toEqual({ status: "pending" });
    release();
    const saved = await saving;
    expect(await save(f, body, userId)).toEqual(saved);
    const changed = clone(body); changed.scenarioName = "Changed";
    await expect(save(f, changed, userId)).rejects.toMatchObject({ code: "LAB_SCENARIO_CONFLICT" });
    await removeIssueScenario({ scenarioId: saved.scenarioId, userId });
    await expect(save(f, body, userId)).rejects.toMatchObject({ code: "LAB_SCENARIO_RESTART" });
    const revokeBody = await prepare(f, userId);
    const revoke = { post: vi.fn(async (...args) => {
      const result = await post(...args);
      await Participation.deleteOne({ issue: f.issue._id, expert: f.first._id });
      return result;
    }) };
    await expect(save(f, revokeBody, userId, { httpClient: revoke })).rejects.toMatchObject({ statusCode: 403 });
    expect(await IssueScenario.countDocuments()).toBe(0);
  });

  it("rejects cross-issue proofs, expiry during execution and corrupted replay snapshots", async () => {
    const f = await setup(modelKey), body = await prepare(f);
    const other = await setup(modelKey), otherBody = await prepare(other);
    const crossed = clone(body);
    crossed.experimentalLab.confirmationToken = otherBody.experimentalLab.confirmationToken;
    await expect(save(f, crossed)).rejects.toMatchObject({ code: "LAB_PREVIEW_STALE" });
    const post = f.httpClient.post.getMockImplementation();
    const now = Date.now();
    const expire = { post: vi.fn(async (...args) => {
      const result = await post(...args);
      vi.spyOn(Date, "now").mockReturnValue(now + 16 * 60_000);
      return result;
    }) };
    try {
      await expect(save(f, body, f.auth.userId, { httpClient: expire })).rejects.toMatchObject({ code: "LAB_PREVIEW_STALE" });
    } finally { vi.restoreAllMocks(); }
    expect(await IssueScenario.countDocuments()).toBe(0);
    const fresh = await prepare(f), saved = await save(f, fresh);
    await IssueScenario.updateOne({ _id: saved.scenarioId }, { "config.experimentalLab.hash": "0".repeat(64) });
    await expect(save(f, fresh)).rejects.toMatchObject({ code: "LAB_SCENARIO_CONFLICT" });
  });

  it("scopes the same request ID independently to actor and issue", async () => {
    const f = await setup(modelKey), other = await setup(modelKey, { existingOwner: f.owner });
    const userId = String(f.first._id), ownerBody = await prepare(f);
    const expertBody = await prepare(f, userId), otherBody = await prepare(other);
    expertBody.experimentalLab.requestId = otherBody.experimentalLab.requestId = ownerBody.experimentalLab.requestId;
    const results = [await save(f, ownerBody), await save(f, expertBody, userId), await save(other, otherBody)];
    expect(new Set(results.map(r => r.scenarioId)).size).toBe(3);
    expect(await save(f, ownerBody)).toEqual(results[0]);
    expect(await save(f, expertBody, userId)).toEqual(results[1]);
    expect(await save(other, otherBody)).toEqual(results[2]);
  });
});

it("preserves the recorded MARCOS tolerance and its equal redistribution rule", async () => {
  const f = await setup("marcos", { weights: [.333, .666] });
  const base = await loadPrivateWeights("marcos", f.auth);
  expect(base.vector.weights).toEqual([.333, .666]);
  const preview = await previewPrivateWeights("marcos", { ...f.auth,
    body: { base: base.token, input: full([.333, .666]) }, httpClient: f.httpClient });
  expect(preview.weights.map(w => w.weight)).toEqual([.333, .666]);
  const g = await setup("marcos", { weights: [1, 0] });
  const b = await loadPrivateWeights("marcos", g.auth);
  const changed = resolvePrivateWeights("marcos", b, { criterionId: "x", weight: .8 });
  expect(changed.weights).toEqual([.8, .19999999999999996]);
});

describe.each(["aras", "marcos"])("%s derived weight grid", model => {
  it("prepares once, keeps official evidence immutable and serves authorized exact samples", async () => {
    const f = await setup(model), base = await loadPrivateWeights(model, f.auth);
    const stage = await IssueStageResult.findById(f.stageId).lean();
    const attempt = await IssueExecutionAttempt.findById(f.attemptId).lean();
    await IssueLabSliderGrid.init();
    // Transport stub checks the backend contract. Native numerical tests cover the calculations.
    const httpClient = { post: vi.fn(async (_url, body) => ({
      data: { success: true, data: { version: 1, variants: body.variants.map(v => ({
        hash: v.hash, status: "valid", scores: stage.result.rawOutput.collective_scores,
        ranking: stage.result.rawOutput.collective_ranking, ranks: base.evidence.ranks, discriminates: true,
      })) } },
    })) };
    await Promise.all([1, 2].map(() => tryPrepareSliderGrids({ issue: f.issue, dependencies: { httpClient } })));
    expect(await IssueLabSliderGrid.countDocuments()).toBe(1);
    expect(await readPrivateWeightGrid(model, base)).toMatchObject({ status: "ready" });
    const calls = httpClient.post.mock.calls.length;
    expect(calls).toBeGreaterThan(1);
    await tryPrepareSliderGrids({ issue: f.issue, dependencies: { httpClient } });
    expect(httpClient.post).toHaveBeenCalledTimes(calls);
    const body = { base: base.token, criterionId: "x" };
    const curve = await getPrivateWeightCurve(model, { ...f.auth, userId: f.first._id, body, dependencies: { httpClient } });
    expect(curve.source).toBe("precomputed");
    expect(curve.samples).toHaveLength(101);
    expect(curve.entries.find(e => e.hash === base.vector.hash).scores).toEqual(stage.result.rawOutput.collective_scores);
    expect(httpClient).toBeDefined();
    await expect(getPrivateWeightCurve(model, { ...f.auth, userId: f.outsider._id, body })).rejects.toMatchObject({ statusCode: 403 });
    await expect(getPrivateWeightCurve(model, { ...f.auth, body: { ...body, base: { ...base.token, snapshotHash: "0".repeat(64) } } }))
      .rejects.toMatchObject({ code: "LAB_BASE_STALE" });
    expect(await IssueStageResult.findById(f.stageId).lean()).toEqual(stage);
    expect(await IssueExecutionAttempt.findById(f.attemptId).lean()).toEqual(attempt);
    await Issue.updateOne({ _id: f.issue._id }, { enableExperimentalLab: false });
    await expect(getPrivateWeightCurve(model, { ...f.auth, body })).rejects.toMatchObject({ code: "LAB_SCENARIO_UNSUPPORTED" });
    const off = await Issue.findById(f.issue._id).lean();
    await tryPrepareSliderGrids({ issue: off, dependencies: { httpClient } });
    expect(httpClient.post).toHaveBeenCalledTimes(calls);
    expect(await IssueLabSliderGrid.countDocuments()).toBe(1);
  });

  it("fences expired claims and retries failed work with a bounded on-demand fallback", async () => {
    const f = await setup(model), base = await loadPrivateWeights(model, f.auth);
    await IssueLabSliderGrid.init();
    const first = await claimPrivateGrid(base, model);
    await IssueLabSliderGrid.updateOne(privateGridKey(base, model), { leaseUntil: new Date(0) });
    const second = await claimPrivateGrid(base, model);
    expect(second).toBeTruthy();
    expect(second).not.toBe(first);
    expect(await finishPrivateGrid(base, model, first, { status: "ready" })).toBe(false);
    expect(await finishPrivateGrid(base, model, second, { status: "unavailable", reason: "calculation_failed",
      curves: null, entries: null })).toBe(true);
    expect(await claimPrivateGrid(base, model)).toBeNull();
    const httpClient = { post: vi.fn(async (_url, body) => ({ data: { success: true, data: { version: 1,
      variants: body.variants.map(v => ({ hash: v.hash, status: "valid",
        scores: base.officialStage.result.rawOutput.collective_scores, ranking: base.officialStage.result.rawOutput.collective_ranking,
        ranks: base.evidence.ranks, discriminates: true })) } } })) };
    const curve = await getPrivateWeightCurve(model, { ...f.auth, body: { base: base.token, criterionId: "x" }, dependencies: { httpClient } });
    expect(curve.source).toBe("on-demand");
    expect((await readPrivateWeightGrid(model, base)).status).toBe("unavailable");
    await IssueLabSliderGrid.updateOne(privateGridKey(base, model), { retryAfter: new Date(0) });
    expect(await claimPrivateGrid(base, model)).toBeTruthy();
  });
});
