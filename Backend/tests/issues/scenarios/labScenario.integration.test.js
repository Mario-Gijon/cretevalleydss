import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import evidence from "../experimentalLab/fixtures/numeric-evidence.json";
import { Issue } from "../../../models/Issues.js";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { IssueScenario } from "../../../models/IssueScenarios.js";
import { Participation } from "../../../models/Participations.js";
import { signSaveConfirmation, verifySaveConfirmation, requireSaveCapability } from "../../../modules/issues/experimentalLab/saveConfirmationContract.js";
import { resolveLabVector } from "../../../modules/issues/experimentalLab/weightContract.js";
import { createLabIssueScenario } from "../../../modules/issues/scenarios/createLabIssueScenario.js";
import { removeIssueScenario } from "../../../modules/issues/scenarios/removeIssueScenario.js";
import { buildScenarioCompatibilityMetadata } from "../../../modules/issues/scenarios/validateScenarioModelCompatibility.js";
import { getExperimentalLab, tryPrepareExperimentalLab, previewExperimentalLab, loadOfficialLabBase } from "../../../modules/issues/experimentalLab/experimentalLabService.js";
import { buildIssueHistoryDocument } from "../../../modules/issues/history/index.js";
import { buildAnalysisContext, projectExecutionAnalysisContext } from "../../../modules/issues/resultsAnalysis/index.js";
import { writeIssueStateSnapshot } from "../../../modules/issues/stateSnapshots/issueStateSnapshot.js";
import { serializeScenarios } from "../../../modules/issues/finished/finishedPayload/serializers/serializeScenarios.js";
import { createConfirmedUser, createIssueFixture, createIssueModel } from "../../setup/fixtures.js";
import { setupMongoDbTestHooks } from "../../setup/database.js";

setupMongoDbTestHooks();
const clone = (x) => structuredClone(x);

// Independent, small numeric fixture for the transport boundary.
function output(weights, mode) {
  const b = evidence.base, columns = b.criterionIds.map((_, j) => {
    const col = b.matrix.map((row) => row[j]), norm = Math.hypot(...col);
    return col.map((v) => norm ? v / norm * weights[j] : 0);
  });
  const weightedMatrix = b.matrix.map((_, i) => columns.map((col) => col[i]));
  const positiveIdeal = columns.map((col, j) => (b.directions[j] === "max" ? Math.max : Math.min)(...col));
  const negativeIdeal = columns.map((col, j) => (b.directions[j] === "max" ? Math.min : Math.max)(...col));
  const positiveDistances = weightedMatrix.map((row) => Math.hypot(...row.map((v, j) => v - positiveIdeal[j])));
  const negativeDistances = weightedMatrix.map((row) => Math.hypot(...row.map((v, j) => v - negativeIdeal[j])));
  const scores = positiveDistances.map((p, i) => p + negativeDistances[i] ? negativeDistances[i] / (p + negativeDistances[i]) : .5);
  const ranking = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a] || (mode === "ordinal" ? b - a : a - b));
  let last = null, rank = 0;
  const ranks = [];
  ranking.forEach((i, p) => {
    if (mode === "ordinal" || last === null || Math.abs(last - scores[i]) > Math.max(1e-15, Math.abs(last) * 1e-12)) {
      rank = p + 1; last = scores[i];
    }
    ranks[i] = rank;
  });
  return { version: 1, base: { ...clone(b), weights }, weightedMatrix, positiveIdeal, negativeIdeal,
    positiveDistances, negativeDistances, scores, ranking, ranks,
    discriminates: positiveIdeal.some((v, i) => v !== negativeIdeal[i]) };
}
function transport() {
  return { post: vi.fn(async (url, body) => {
    const variants = body.variants.map(({ hash, weights }) => {
      const e = output(weights, body.rankingMode);
      return { hash, scores: e.scores, ranking: e.ranking, ranks: e.ranks, discriminates: e.discriminates, e };
    });
    const data = url.endsWith("/scenario") ? { version: 1, hash: variants[0].hash, rawOutput: {
      collective_matrix: clone(evidence.base.matrix),
      matrix_used: body.rankingMode === "ordinal" ? evidence.base.matrix.map((r) => r.slice(0, 2)) : variants[0].e.weightedMatrix,
      collective_scores: variants[0].scores, collective_ranking: variants[0].ranking,
      ranks: variants[0].ranks, discriminates: variants[0].discriminates, numericEvidence: variants[0].e,
    } } : { version: 1, variants: variants.map(({ e, ...v }) => v) };
    return { status: 200, data: { success: true, data } };
  }) };
}

async function fixture(version = 1, { withHistory = false } = {}) {
  const owner = await createConfirmedUser();
  const modelId = withHistory ? (await createIssueModel({ apiModelKey: "topsis" }))._id : new mongoose.Types.ObjectId();
  const issue = await createIssueFixture({ ownerId: owner._id, modelId, active: false, currentStage: "finished",
    apiModelKey: "topsis", ...(version === 2 ? { inputContractVersion: 2 } : {}), enableExperimentalLab: true,
    experimentalLabCapability: { version: 1, contract: "topsisNumericWeightsV1" } });
  const stageId = new mongoose.Types.ObjectId(), attemptId = new mongoose.Types.ObjectId();
  const raw = { collective_matrix: clone(evidence.base.matrix),
    matrix_used: version === 1 ? evidence.base.matrix.map((r) => r.slice(0, 2)) : clone(evidence.weightedMatrix),
    collective_scores: evidence.scores, collective_ranking: evidence.ranking, ranks: evidence.ranks,
    discriminates: evidence.discriminates, numericEvidence: clone(evidence), plots_graphic: {} };
  const standard = { rankedAlternatives: evidence.ranking.map((i) => ({ alternativeId: evidence.base.alternativeIds[i],
    name: evidence.base.alternativeIds[i], score: evidence.scores[i], rank: evidence.ranks[i] })),
    collectiveEvaluations: {}, plotsGraphic: {}, consensusMeasure: null, consensusLifecycle: null, rawOutput: raw };
  const request = { body: { modelParameters: { weights: { x: .4, y: .35, z: .25 } }, evaluations: [],
    context: { issue: { id: String(issue._id), ...(version === 2 ? { inputContractVersion: 2 } : {}) },
      criteria: evidence.base.criterionIds.map((id, i) => ({ id, name: id, type: evidence.base.directions[i],
        ...(version === 1 ? { expressionDomain: { typeKey: "numericContinuous" } } : { evaluationMode: "objective" }) })),
      alternatives: evidence.base.alternativeIds.map((id) => ({ id, name: id })), weights: { x: .4, y: .35, z: .25 } } } };
  const stage = await IssueStageResult.create({ _id: stageId, issue: issue._id, stage: "alternativeEvaluation", consensusPhase: 0,
    executionAttempt: attemptId, result: { standardResult: standard, modelExecution: { apiModelKey: "topsis" }, rawOutput: raw } });
  await IssueExecutionAttempt.create({ _id: attemptId, issue: issue._id, scope: "issueStage",
    actorType: "user", actorUser: owner._id, correlationId: randomUUID(), evaluationStage: "alternativeEvaluation",
    issueStage: "alternativeEvaluation", consensusPhase: 0, modelContext: { modelId, apiModelKey: "topsis" },
    request, status: "succeeded", startedAt: new Date(), completedAt: new Date(), normalizedResult: standard,
    application: { status: "applied", entityType: "stageResult", entityId: stageId,
      completedAt: new Date(), resultSnapshot: stage.toObject() } });
  if (withHistory) {
    await writeIssueStateSnapshot({ issue, snapshotType: "creation", occurredAt: new Date(), correlationId: randomUUID() });
    await writeIssueStateSnapshot({ issue, snapshotType: "consensusPhaseStart", consensusPhase: 0,
      occurredAt: new Date(), correlationId: randomUUID() });
  }
  const httpClient = transport();
  await tryPrepareExperimentalLab({ issue, dependencies: { httpClient } });
  const lab = await getExperimentalLab({ issueId: issue._id, userId: owner._id });
  expect(lab.showLab).toBe(true);
  httpClient.post.mockClear();
  const entry = lab.entries.find((e) => e.hash !== lab.baseHash);
  const body = { targetModelId: String(modelId), scenarioName: "Investment priority 63%", scenarioDescription: "A precise test",
    experimentalLab: { version: 1, base: lab.base, hash: entry.hash, requestId: randomUUID(),
      input: { weights: lab.criterionIds.map((criterionId, i) => ({ criterionId, weight: entry.weights[i] })) } } };
  const preview = await previewExperimentalLab({ issueId: issue._id, userId: owner._id,
    body: { base: lab.base, input: body.experimentalLab.input }, dependencies: { httpClient } });
  body.experimentalLab.confirmationToken = preview.confirmationToken;
  httpClient.post.mockClear();
  return { issue, owner, stageId, attemptId, lab, body, httpClient, generateAnalysis: vi.fn().mockResolvedValue(null) };
}
const save = (f, overrides = {}) => createLabIssueScenario({ issueId: f.issue._id, userId: f.owner._id,
  body: f.body, httpClient: f.httpClient, generateAnalysis: f.generateAnalysis, ...overrides });

describe("Experimental Lab scenario", () => {
  it("exposes the saved result and provenance to Finished and Analysis", async () => {
    const f = await fixture(2, { withHistory: true });
    const saved = await save(f);
    const scenario = await IssueScenario.findById(saved.scenarioId).populate("createdBy", "name email")
      .populate("targetModel", "name").lean();
    const finished = serializeScenarios({ scenarios: [scenario] })[0];
    expect(finished.phaseResults[0].provenance).toMatchObject({ version: 1, hash: f.body.experimentalLab.hash });
    const history = await buildIssueHistoryDocument({ issueId: f.issue._id, scenarioActorId: f.owner._id, scenarioId: saved.scenarioId });
    const context = buildAnalysisContext(history);
    const projected = projectExecutionAnalysisContext({ analysisContext: context, executionKey: saved.scenarioId });
    const selected = projected.analysisContext.rounds[0].selectedExecution;
    expect(selected.input.modelParameters.weights).toEqual(scenario.phaseResults[0].requestSnapshot.modelParameters.weights);
    expect(selected.result.rawOutput.numericEvidence).toEqual(scenario.phaseResults[0].result.rawOutput.numericEvidence);
    expect(selected.modelContext.labScenario.source.kind).toBe("dms");
  });

  it.each([1, 2])("saves and replays v%i with full evidence and no second DMS call", async (version) => {
    const f = await fixture(version);
    const stage = await IssueStageResult.findById(f.stageId).lean();
    const official = await IssueExecutionAttempt.findById(f.attemptId).lean();
    const first = await save(f);
    expect(first.status).toBe("ready");
    expect(f.httpClient.post).toHaveBeenCalledTimes(1);
    expect(f.httpClient.post.mock.calls[0][0]).toMatch(/\/experimental-lab\/topsis\/scenario$/);
    const scenario = await IssueScenario.findById(first.scenarioId).lean();
    const attempt = await IssueExecutionAttempt.findById(scenario.phaseResults[0].execution.attemptId).lean();
    expect(attempt.application.status).toBe("applied");
    expect(attempt.request.executionInput.context.issue.inputContractVersion).toBe(version === 2 ? 2 : undefined);
    expect(scenario.phaseResults[0].result.rawOutput.numericEvidence.base.weights).toEqual(
      evidence.base.criterionIds.map((id) => attempt.request.executionInput.modelParameters.weights[id]));
    expect(scenario.config.experimentalLab.hash).toBe(f.body.experimentalLab.hash);
    expect(await save(f)).toEqual(first);
    const again = clone(f.body); again.experimentalLab.requestId = randomUUID(); again.scenarioName = "Second name";
    const second = await save(f, { body: again });
    expect(f.httpClient.post).toHaveBeenCalledTimes(1);
    const reused = await IssueScenario.findById(second.scenarioId).lean();
    const reuseAttempt = await IssueExecutionAttempt.findById(reused.phaseResults[0].execution.attemptId).lean();
    expect(reuseAttempt.request.reuse).toMatchObject({ kind: "scenario", scenarioId: first.scenarioId });
    expect(reuseAttempt.response).toBeNull();
    expect(reused.phaseResults[0].result.standardResult).toEqual(scenario.phaseResults[0].result.standardResult);
    expect(await IssueStageResult.findById(f.stageId).lean()).toEqual(stage);
    expect(await IssueExecutionAttempt.findById(f.attemptId).lean()).toEqual(official);
  });

  it("reuses the official base without claiming a service call", async () => {
    const f = await fixture(2), body = clone(f.body);
    body.experimentalLab.hash = f.lab.baseHash;
    body.experimentalLab.input.weights = f.lab.criterionIds.map((criterionId, i) => ({ criterionId, weight: f.lab.entries[0].weights[i] }));
    const preview = await previewExperimentalLab({ issueId: f.issue._id, userId: f.owner._id,
      body: { base: f.lab.base, input: body.experimentalLab.input }, dependencies: { httpClient: f.httpClient } });
    body.experimentalLab.confirmationToken = preview.confirmationToken;
    const saved = await save(f, { body });
    const scenario = await IssueScenario.findById(saved.scenarioId).lean();
    const attempt = await IssueExecutionAttempt.findById(scenario.phaseResults[0].execution.attemptId).lean();
    expect(attempt.request.reuse).toMatchObject({ kind: "official", executionAttemptId: String(f.attemptId) });
    expect(attempt.response).toBeNull();
    expect(f.httpClient.post).not.toHaveBeenCalled();
  });

  it("rejects foreign users, participants, stale bases, forged hashes and changed replay payloads", async () => {
    const f = await fixture(), stranger = await createConfirmedUser(), expert = await createConfirmedUser();
    await Participation.create({ issue: f.issue._id, expert: expert._id, invitationStatus: "accepted" });
    await expect(save(f, { userId: stranger._id })).rejects.toMatchObject({ statusCode: 403 });
    const stale = clone(f.body); stale.experimentalLab.base.snapshotHash = "0".repeat(64);
    await expect(save(f, { body: stale })).rejects.toMatchObject({ statusCode: 409 });
    const forged = clone(f.body); forged.experimentalLab.hash = "0".repeat(64);
    await expect(save(f, { body: forged })).rejects.toMatchObject({ statusCode: 409 });
    const other = await fixture();
    await expect(save(other, { body: f.body })).rejects.toMatchObject({ statusCode: 409 });
    expect(f.httpClient.post).not.toHaveBeenCalled();
    await save(f);
    const changed = clone(f.body); changed.scenarioName = "Different";
    await expect(save(f, { body: changed })).rejects.toMatchObject({ statusCode: 409 });
    await expect(save(f, { userId: expert._id })).rejects.toMatchObject({ code: "LAB_PREVIEW_STALE" });
    const expertBody = clone(f.body);
    const expertPreview = await previewExperimentalLab({ issueId: f.issue._id, userId: expert._id,
      body: { base: f.lab.base, input: expertBody.experimentalLab.input }, dependencies: { httpClient: f.httpClient } });
    expertBody.experimentalLab.confirmationToken = expertPreview.confirmationToken;
    const expertSave = await save(f, { userId: expert._id, body: expertBody });
    expect(expertSave.scenarioId).not.toBe((await save(f)).scenarioId);
    expect(await IssueScenario.findById(expertSave.scenarioId).lean()).toMatchObject({ createdBy: expert._id });
  });

  it("binds the signed confirmation to actor, issue, version, snapshot, vector and expiry", async () => {
    const f = await fixture(), base = await loadOfficialLabBase(f.issue);
    const vector = resolveLabVector(base, f.body.experimentalLab.input);
    const args = { issue: f.issue, base, vector, userId: f.owner._id };
    const token = f.body.experimentalLab.confirmationToken;
    expect(verifySaveConfirmation(token, args).outcomeDigest).toMatch(/^[a-f0-9]{64}$/);
    const expired = signSaveConfirmation({ ...args, outcome: f.lab.entries.find(e => e.hash === vector.hash), now: 0 });
    for (const [proof, changes] of [
      [expired, {}], [token + "x", {}], [token, { userId: new mongoose.Types.ObjectId() }],
      [token, { issue: { ...f.issue.toObject(), _id: new mongoose.Types.ObjectId() } }],
      [token, { base: { ...base, rankingMode: "changed" } }],
      [token, { vector: base.vector }],
    ]) expect(() => verifySaveConfirmation(proof, { ...args, ...changes })).toThrow();
    expect(() => requireSaveCapability(f.issue, 2)).toThrow();
    expect(() => requireSaveCapability({ ...f.issue.toObject(), apiModelKey: "edas" })).toThrow();
    const unsigned = clone(f.body); delete unsigned.experimentalLab.confirmationToken;
    await expect(save(f, { body: unsigned })).rejects.toMatchObject({ statusCode: 400 });
    const tampered = clone(f.body); tampered.experimentalLab.confirmationToken += "x";
    await expect(save(f, { body: tampered })).rejects.toMatchObject({ code: "LAB_PREVIEW_STALE" });
    expect(await IssueScenario.countDocuments({ issue: f.issue._id })).toBe(0);
  });

  it("denies OFF and rechecks authorization before applying an in-flight save", async () => {
    const f = await fixture(), outsider = await createConfirmedUser();
    await expect(previewExperimentalLab({ issueId: f.issue._id, userId: outsider._id,
      body: { base: f.lab.base, input: f.body.experimentalLab.input } })).rejects.toMatchObject({ statusCode: 403 });
    const post = f.httpClient.post.getMockImplementation();
    let release; const wait = new Promise(resolve => { release = resolve; });
    f.httpClient.post.mockImplementation(async (...args) => { await wait; return post(...args); });
    const pending = save(f).then(() => null, error => error);
    await vi.waitFor(() => expect(f.httpClient.post).toHaveBeenCalledTimes(1));
    await Issue.updateOne({ _id: f.issue._id }, { $set: { enableExperimentalLab: false } });
    release();
    expect(await pending).toMatchObject({ code: "LAB_SCENARIO_UNSUPPORTED" });
    await expect(save(f)).rejects.toMatchObject({ code: "LAB_SCENARIO_UNSUPPORTED" });
    expect(await IssueScenario.countDocuments({ issue: f.issue._id })).toBe(0);
  });

  it("rejects a changed trusted calculation and a changed official request snapshot", async () => {
    const f = await fixture();
    const post = f.httpClient.post.getMockImplementation();
    f.httpClient.post.mockImplementation(async (...args) => {
      const response = await post(...args);
      const raw = response.data.data.rawOutput;
      raw.numericEvidence.scores[0] = raw.collective_scores[0] = .123456;
      return response;
    });
    await expect(save(f)).rejects.toMatchObject({ code: "LAB_PREVIEW_STALE" });
    expect(await IssueScenario.countDocuments({ issue: f.issue._id })).toBe(0);
    await IssueExecutionAttempt.updateOne({ _id: f.attemptId }, { $set: { "request.body.context.issue.extra": "changed" } });
    await expect(save(f)).rejects.toMatchObject({ code: "LAB_PREVIEW_STALE" });
  });

  it("rechecks expert access before applying a calculation", async () => {
    const f = await fixture(), expert = await createConfirmedUser();
    const participation = await Participation.create({ issue: f.issue._id, expert: expert._id, invitationStatus: "accepted" });
    const preview = await previewExperimentalLab({ issueId: f.issue._id, userId: expert._id,
      body: { base: f.lab.base, input: f.body.experimentalLab.input }, dependencies: { httpClient: f.httpClient } });
    const body = clone(f.body); body.experimentalLab.confirmationToken = preview.confirmationToken;
    const post = f.httpClient.post.getMockImplementation();
    f.httpClient.post.mockClear();
    let release; const wait = new Promise(resolve => { release = resolve; });
    f.httpClient.post.mockImplementation(async (...args) => { await wait; return post(...args); });
    const pending = save(f, { userId: expert._id, body }).then(() => null, error => error);
    await vi.waitFor(() => expect(f.httpClient.post).toHaveBeenCalledTimes(1));
    await Participation.deleteOne({ _id: participation._id });
    release();
    expect(await pending).toMatchObject({ statusCode: 403 });
    expect(await IssueScenario.countDocuments({ issue: f.issue._id })).toBe(0);
  });

  it("shares an in-flight request and rejects extra client evidence", async () => {
    const f = await fixture(2);
    const bad = clone(f.body); bad.experimentalLab.scores = [1, 0, 0];
    await expect(save(f, { body: bad })).rejects.toMatchObject({ statusCode: 400 });
    const post = f.httpClient.post.getMockImplementation();
    let release; const wait = new Promise((resolve) => { release = resolve; });
    f.httpClient.post.mockImplementation(async (...args) => { await wait; return post(...args); });
    const first = save(f);
    await vi.waitFor(() => expect(f.httpClient.post).toHaveBeenCalledTimes(1));
    expect(await save(f)).toEqual({ status: "pending" });
    release();
    const ready = await first;
    expect(await save(f)).toEqual(ready);
    expect(await IssueScenario.countDocuments({ issue: f.issue._id })).toBe(1);
    expect(f.httpClient.post).toHaveBeenCalledTimes(1);
    await removeIssueScenario({ scenarioId: ready.scenarioId, userId: f.owner._id });
    await expect(save(f)).rejects.toMatchObject({ code: "LAB_SCENARIO_RESTART" });
    expect(await IssueScenario.countDocuments({ issue: f.issue._id })).toBe(0);
  });

  it("expires an abandoned attempt without applying a late result", async () => {
    const f = await fixture();
    const post = f.httpClient.post.getMockImplementation();
    let release; const wait = new Promise((resolve) => { release = resolve; });
    f.httpClient.post.mockImplementation(async (...args) => { await wait; return post(...args); });
    const first = save(f).then(() => null, (error) => error);
    await vi.waitFor(() => expect(f.httpClient.post).toHaveBeenCalledTimes(1));
    await IssueExecutionAttempt.updateOne({ issue: f.issue._id, scope: "scenario", status: "running" },
      { $set: { startedAt: new Date(Date.now() - 181_000) } });
    await expect(save(f)).rejects.toMatchObject({ statusCode: 409, code: "LAB_SCENARIO_RESTART" });
    release();
    expect(await first).toBeInstanceOf(Error);
    expect(await IssueScenario.countDocuments({ issue: f.issue._id })).toBe(0);
    const retry = clone(f.body); retry.experimentalLab.requestId = randomUUID();
    expect((await save(f, { body: retry })).status).toBe("ready");
  });

  it("keeps the general v2 scenario guard closed", () => {
    const guard = buildScenarioCompatibilityMetadata({ issue: { inputContractVersion: 2 },
      targetModel: {}, issueDomainSnapshots: [] });
    expect(guard.compatible).toBe(false);
    expect(guard.reasons[0]).toMatch(/version 2/);
  });
});
