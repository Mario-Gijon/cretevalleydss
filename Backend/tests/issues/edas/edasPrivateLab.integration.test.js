import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import outputs from "./fixtures/edas-weights.json";
import { Issue } from "../../../models/Issues.js";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { IssueScenario } from "../../../models/IssueScenarios.js";
import { Participation } from "../../../models/Participations.js";
import { loadEdasWeights, previewEdasWeights } from "../../../modules/issues/experimentalLab/edasWeightsService.js";
import { createEdasLabScenario } from "../../../modules/issues/scenarios/createEdasLabScenario.js";
import { requireSaveCapability, verifySaveConfirmation } from "../../../modules/issues/experimentalLab/saveConfirmationContract.js";
import { removeIssueScenario } from "../../../modules/issues/scenarios/removeIssueScenario.js";
import { createConfirmedUser, createIssueFixture, createIssueModel } from "../../setup/fixtures.js";
import { IssueLabSliderGrid } from "../../../models/IssueLabSliderGrids.js";
import { tryPrepareSliderGrids } from "../../../modules/issues/experimentalLab/prepareSliderGrids.js";
import { getPrivateWeightCurve, readPrivateWeightGrid } from "../../../modules/issues/experimentalLab/privateWeightGrid.js";
import { setupMongoDbTestHooks } from "../../setup/database.js";

setupMongoDbTestHooks();
const clone = v => structuredClone(v);
async function setup({ lab = true, version = 1 } = {}) {
  const [owner, expertA, expertB, outsider] = await Promise.all(Array.from({ length: 4 }, () => createConfirmedUser()));
  const model = await createIssueModel({ apiModelKey: "edas" });
  const issue = await createIssueFixture({ ownerId: owner._id, modelId: model._id, apiModelKey: "edas",
    apiEndpoint: { method: "POST", path: "/edas" }, active: false, currentStage: "finished",
    ...(version === 2 ? { inputContractVersion: 2 } : {}), enableExperimentalLab: lab,
    experimentalLabCapability: { version: 1, contract: "edasNumericWeightsV1" },
    modelParameters: { weights: { x: .6, y: .4 } } });
  await Participation.create([expertA, expertB].map(expert => ({ issue: issue._id, expert: expert._id, invitationStatus: "accepted" })));
  const stageId = new mongoose.Types.ObjectId(), attemptId = new mongoose.Types.ObjectId();
  const raw = clone(outputs["0.6,0.4"]);
  const ids = raw.edasRanking.alternativeIds;
  const collectiveEvaluations = Object.fromEntries(ids.map((id, i) => [id, { x: raw.collective_matrix[i][0], y: raw.collective_matrix[i][1] }]));
  const standard = { rankedAlternatives: raw.collective_ranking.map(i => ({ alternativeId: ids[i], name: ids[i],
    score: raw.collective_scores[i], rank: raw.edasRanking.ranks[i] })), collectiveEvaluations,
    plotsGraphic: {}, consensusMeasure: null, rawOutput: raw };
  const request = { modelParameters: { weights: { x: .6, y: .4 } }, evaluations: [],
    context: { issue: { id: String(issue._id), ...(version === 2 ? { inputContractVersion: 2 } : {}) },
      structure: { key: "alternativeCriteriaMatrix", stage: "alternativeEvaluation" },
      alternatives: ids.map(id => ({ id, name: id })),
      criteria: ["x", "y"].map((id, i) => ({ id, name: id, type: i ? "cost" : "benefit",
        expressionDomain: { typeKey: "numericContinuous" }, ...(version === 2 ? { evaluationMode: "expert" } : {}) })) } };
  const stage = await IssueStageResult.create({ _id: stageId, issue: issue._id, stage: "alternativeEvaluation",
    consensusPhase: 0, executionAttempt: attemptId, result: { rawOutput: raw, standardResult: standard,
      modelExecution: { apiModelKey: "edas", structureKey: "alternativeCriteriaMatrix" } } });
  await IssueExecutionAttempt.create({ _id: attemptId, issue: issue._id, scope: "issueStage", actorType: "user",
    actorUser: owner._id, correlationId: randomUUID(), evaluationStage: "alternativeEvaluation",
    issueStage: "alternativeEvaluation", consensusPhase: 0,
    modelContext: { modelId: model._id, apiModelKey: "edas", evaluationStructureKey: "alternativeCriteriaMatrix" },
    request: { method: "POST", apiEndpointPath: "/edas", body: request }, status: "succeeded",
    startedAt: new Date(), completedAt: new Date(), normalizedResult: standard,
    application: { status: "applied", entityType: "stageResult", entityId: stageId, resultSnapshot: stage.toObject() } });
  const httpClient = { post: vi.fn(async (_url, input) => {
    const w = input.modelParameters.weights;
    const rawOutput = clone(outputs[[w.x, w.y].join(",")]);
    if (!rawOutput) throw new Error("Unsupported synthetic vector");
    return { status: 200, data: { success: true, data: { ...clone(standard), rawOutput,
      rankedAlternatives: rawOutput.collective_ranking.map(i => ({ alternativeId: ids[i], name: ids[i],
        score: rawOutput.collective_scores[i], rank: rawOutput.edasRanking.ranks[i] })) } } };
  }) };
  const auth = { issueId: String(issue._id), userId: String(owner._id) };
  return { owner, expertA, expertB, outsider, issue, model, stageId, attemptId, httpClient, auth };
}
async function prepare(f, userId = f.auth.userId) {
  const base = await loadEdasWeights({ ...f.auth, userId });
  const input = { weights: [{ criterionId: "x", weight: .8 }, { criterionId: "y", weight: .2 }] };
  const preview = await previewEdasWeights({ ...f.auth, userId, body: { base: base.token, input }, httpClient: f.httpClient });
  return { targetModelId: String(f.model._id), scenarioName: "Private EDAS", scenarioDescription: "Synthetic",
    experimentalLab: { version: 1, base: base.token, input, hash: preview.hash, requestId: randomUUID(),
      confirmationToken: preview.confirmationToken } };
}
const save = (f, body, userId = f.auth.userId, extra = {}) => createEdasLabScenario({ ...f.auth, userId, body,
  httpClient: f.httpClient, generateAnalysis: vi.fn().mockResolvedValue(null), ...extra });

describe("private EDAS weight confirmation", () => {
  it.each([1, 2])("converges for creator and two experts on v%i without altering official evidence", async version => {
    const f = await setup({ version });
    const stage = await IssueStageResult.findById(f.stageId).lean();
    const official = await IssueExecutionAttempt.findById(f.attemptId).lean();
    const bodies = await Promise.all([f.owner, f.expertA, f.expertB].map(u => prepare(f, String(u._id))));
    const users = [f.owner, f.expertA, f.expertB];
    const results = [];
    for (let i = 0; i < users.length; i++) {
      const actor = String(users[i]._id), body = bodies[i];
      const saved = await save(f, body, actor);
      expect(await save(f, body, actor)).toEqual(saved);
      const scenario = await IssueScenario.findById(saved.scenarioId).lean();
      expect(String(scenario.createdBy)).toBe(actor);
      expect(scenario.phaseResults[0].result.rawOutput.edasRanking.weights).toEqual([.8, .2]);
      const attempt = await IssueExecutionAttempt.findById(scenario.phaseResults[0].execution.attemptId).lean();
      expect(String(attempt.actorUser)).toBe(actor);
      expect(attempt.application.status).toBe("applied");
      results.push(saved.scenarioId);
    }
    expect(new Set(results).size).toBe(3);
    await expect(removeIssueScenario({ scenarioId: results[0], userId: f.expertA._id })).rejects.toMatchObject({ statusCode: 404 });
    await expect(save(f, bodies[0], String(f.expertA._id))).rejects.toMatchObject({ code: "LAB_PREVIEW_STALE" });
    await expect(save(f, bodies[0], String(f.outsider._id))).rejects.toMatchObject({ statusCode: 403 });
    await expect(loadEdasWeights({ ...f.auth, userId: String(f.outsider._id) })).rejects.toMatchObject({ statusCode: 403 });
    expect(await IssueStageResult.findById(f.stageId).lean()).toEqual(stage);
    expect(await IssueExecutionAttempt.findById(f.attemptId).lean()).toEqual(official);
    expect(await IssueScenario.countDocuments()).toBe(3);
    expect(f.httpClient.post.mock.calls.every(([url]) => url.endsWith("/edas"))).toBe(true);
  });

  it("fails closed for Lab off, malformed capability and changed official configuration", async () => {
    const f = await setup({ lab: false });
    await expect(loadEdasWeights(f.auth)).rejects.toMatchObject({ code: "LAB_SCENARIO_UNSUPPORTED" });
    await Issue.updateOne({ _id: f.issue._id }, { enableExperimentalLab: true });
    const body = await prepare(f);
    await Issue.updateOne({ _id: f.issue._id }, { "modelParameters.weights.x": .7 });
    await expect(save(f, body)).rejects.toMatchObject({ statusCode: 409 });
    await Issue.updateOne({ _id: f.issue._id }, { "modelParameters.weights.x": .6,
      experimentalLabCapability: { version: 2, contract: "edasNumericWeightsV1" } });
    await expect(save(f, body)).rejects.toMatchObject({ code: "LAB_SCENARIO_UNSUPPORTED" });
    expect(() => requireSaveCapability({ ...f.issue.toObject(), apiModelKey: "unknown", enableExperimentalLab: true })).toThrow();
    expect(await IssueScenario.countDocuments()).toBe(0);
  });

  it("rejects altered proofs, input, result evidence and changed access during execution", async () => {
    const f = await setup();
    const body = await prepare(f, String(f.expertA._id));
    const base = await loadEdasWeights({ ...f.auth, userId: f.expertA._id });
    const vector = { hash: body.experimentalLab.hash, weights: [.8, .2] };
    expect(() => verifySaveConfirmation(body.experimentalLab.confirmationToken, {
      issue: base.issue, base, userId: f.expertA._id, vector, now: Date.now() + 16 * 60_000,
    })).toThrow();
    const altered = clone(body); altered.experimentalLab.confirmationToken += "x";
    await expect(save(f, altered, String(f.expertA._id))).rejects.toMatchObject({ code: "LAB_PREVIEW_STALE" });
    const changed = clone(body); changed.experimentalLab.input.weights[0].weight = .6;
    changed.experimentalLab.input.weights[1].weight = .4;
    await expect(save(f, changed, String(f.expertA._id))).rejects.toMatchObject({ statusCode: 409 });
    const originalPost = f.httpClient.post.getMockImplementation();
    const corrupt = { post: vi.fn(async (...args) => {
      const response = await originalPost(...args);
      response.data.data.rawOutput.edasDistances.sp[0] += .01;
      return response;
    }) };
    await expect(save(f, body, String(f.expertA._id), { httpClient: corrupt })).rejects.toMatchObject({ code: "LAB_PREVIEW_STALE" });
    body.experimentalLab.requestId = randomUUID();
    const revoke = { post: vi.fn(async (...args) => {
      const response = await originalPost(...args);
      await Participation.deleteOne({ issue: f.issue._id, expert: f.expertA._id });
      return response;
    }) };
    await expect(save(f, body, String(f.expertA._id), { httpClient: revoke })).rejects.toMatchObject({ statusCode: 403 });
    expect(await IssueScenario.countDocuments()).toBe(0);
  });

  it("rejects mismatched applied snapshots and changed request IDs", async () => {
    const f = await setup(), body = await prepare(f);
    await save(f, body);
    const changed = clone(body); changed.scenarioName = "Changed";
    await expect(save(f, changed)).rejects.toMatchObject({ code: "LAB_SCENARIO_CONFLICT" });
    await IssueExecutionAttempt.updateOne({ _id: f.attemptId }, { "application.resultSnapshot.result.rawOutput.edasRanking.ranks": [2, 1, 3] });
    await expect(loadEdasWeights(f.auth)).rejects.toMatchObject({ statusCode: 409 });
  });
});

it("prepares EDAS samples only for a verified frozen matrix", async () => {
  const f = await setup();
  const attempt = await IssueExecutionAttempt.findById(f.attemptId).lean();
  const raw = attempt.normalizedResult.rawOutput;
  const ids = raw.edasRanking.alternativeIds;
  // Supply the synthetic expert evaluations missing from the older EDAS fixture.
  await IssueExecutionAttempt.updateOne({ _id: f.attemptId }, { "request.body.evaluations": [{
    expert: { id: "expert" }, payload: Object.fromEntries(ids.map((id, i) => [id, { x: raw.collective_matrix[i][0], y: raw.collective_matrix[i][1] }])) }],
    "request.body.context.criteria.0.expressionDomain.definition": { min: 0, max: 10 },
    "request.body.context.criteria.1.expressionDomain.definition": { min: 0, max: 10 } });
  const base = await loadEdasWeights(f.auth);
  await IssueLabSliderGrid.init();
  const httpClient = { post: async (_url, body) => ({ data: { success: true, data: { version: 1,
    variants: body.variants.map(v => ({ hash: v.hash, status: "valid", scores: raw.collective_scores,
      ranking: raw.collective_ranking, ranks: raw.edasRanking.ranks, discriminates: true })) } } }) };
  await tryPrepareSliderGrids({ issue: f.issue, dependencies: { httpClient } });
  expect((await readPrivateWeightGrid("edas", base)).status).toBe("ready");
  const curve = await getPrivateWeightCurve("edas", { ...f.auth, userId: f.expertA._id,
    body: { base: base.token, criterionId: "x" } });
  expect(curve.source).toBe("precomputed");
  expect(curve.samples).toHaveLength(101);
});
