import { describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import evidence from "./fixtures/numeric-evidence.json";
import { Issue } from "../../../models/Issues.js";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { IssueExperimentalLab } from "../../../models/IssueExperimentalLabs.js";
import { IssueLabSliderGrid } from "../../../models/IssueLabSliderGrids.js";
import { tryPrepareSliderGrids } from "../../../modules/issues/experimentalLab/prepareSliderGrids.js";
import { getTopsisSliderCurve } from "../../../modules/issues/experimentalLab/experimentalLabService.js";
import { IssueScenario } from "../../../models/IssueScenarios.js";
import { IssueStateSnapshot } from "../../../models/IssueStateSnapshots.js";
import { Notification } from "../../../models/Notifications.js";
import { Participation } from "../../../models/Participations.js";
import { ExitUserIssue } from "../../../models/ExitUserIssue.js";
import { prepareIssueCreation } from "../../../modules/issues/creation/createIssue.js";
import { getExperimentalLab, runExperimentalLab, tryPrepareExperimentalLab, getCriterionSensitivity, previewExperimentalLab } from "../../../modules/issues/experimentalLab/experimentalLabService.js";
import { deleteIssueCascade } from "../../../modules/issues/lifecycle/deleteIssueCascade.js";
import { createConfirmedUser, createIssueFixture, createIssueModel, createExpressionDomainFixture,
  buildCreateIssueInfo, persistPreparedIssueCreationInTransaction } from "../../setup/fixtures.js";
import { setupMongoDbTestHooks } from "../../setup/database.js";

setupMongoDbTestHooks();
const capability = { version: 1, contract: "topsisNumericWeightsV1" };
const oid = () => new mongoose.Types.ObjectId();
const client = () => ({ post: vi.fn(async (_url, payload) => ({
  status: 200, data: { success: true, data: { version: 1, variants: payload.variants.map(({ hash }) => ({
    hash, scores: evidence.scores, ranking: evidence.ranking, ranks: evidence.ranks,
    discriminates: evidence.discriminates,
  })) } },
})) });

async function finished(enabled = true, apiModelKey = "arbitrary-model") {
  const owner = await createConfirmedUser(), modelId = oid(), stageId = oid(), attemptId = oid();
  const issue = await createIssueFixture({ ownerId: owner._id, modelId, active: false, currentStage: "finished",
    apiModelKey, enableExperimentalLab: enabled, experimentalLabCapability: capability });
  const request = { body: { context: { issue: { id: String(issue._id), inputContractVersion: 2 },
    criteria: evidence.base.criterionIds.map((id, i) => ({ id, type: evidence.base.directions[i] })),
    alternatives: evidence.base.alternativeIds.map((id) => ({ id })) },
    modelParameters: { weights: { x: .4, y: .35, z: .25 } } } };
  await IssueStageResult.create({ _id: stageId, issue: issue._id, stage: "alternativeEvaluation",
    consensusPhase: 0, executionAttempt: attemptId, result: { standardResult: {},
      modelExecution: { apiModelKey: issue.apiModelKey }, rawOutput: { numericEvidence: evidence } } });
  await IssueExecutionAttempt.create({ _id: attemptId, issue: issue._id, scope: "issueStage",
    actorType: "user", actorUser: owner._id, correlationId: "test", evaluationStage: "alternativeEvaluation",
    issueStage: "alternativeEvaluation", consensusPhase: 0, modelContext: { modelId: String(modelId), apiModelKey: issue.apiModelKey },
    request, status: "succeeded", startedAt: new Date(), application: {
      status: "applied", entityType: "stageResult", entityId: String(stageId),
    }, normalizedResult: { rawOutput: { numericEvidence: evidence } } });
  return { issue, owner, stageId, attemptId, auth: { issueId: issue._id, userId: owner._id } };
}

describe("experimental lab creation", () => {
  it("persists one bounded grid only for opted-in official executions and reads without recalculation", async () => {
    const off = await finished(false, "topsis"), on = await finished(true, "topsis"), httpClient = client();
    const official = await IssueStageResult.findById(on.stageId).lean();
    await tryPrepareSliderGrids({ issue: off.issue, dependencies: { httpClient } });
    expect(await IssueLabSliderGrid.countDocuments({ issue: off.issue._id })).toBe(0);
    await tryPrepareSliderGrids({ issue: on.issue, dependencies: { httpClient } });
    const grid = await IssueLabSliderGrid.findOne({ issue: on.issue._id }).lean();
    expect(grid).toMatchObject({ status: "ready", metrics: { points: 303 } });
    expect(grid.curves.criteria).toHaveLength(3);
    expect(httpClient.post).toHaveBeenCalledTimes(3);
    const base = (await getExperimentalLab(on.auth)).base;
    const curve = await getTopsisSliderCurve({ ...on.auth, body: { base, criterionId: "x" }, dependencies: { httpClient } });
    expect(curve).toMatchObject({ source: "precomputed", criterionId: "x" });
    expect(curve.samples).toHaveLength(101);
    await tryPrepareSliderGrids({ issue: on.issue, dependencies: { httpClient } });
    expect(httpClient.post).toHaveBeenCalledTimes(3);
    expect(await IssueStageResult.findById(on.stageId).lean()).toEqual(official);
  });

  it("records grid failure without invalidating the official result or recalculating on selection", async () => {
    const on = await finished(true, "topsis"), httpClient = { post: vi.fn().mockRejectedValue(Error("unavailable")) };
    const official = await IssueStageResult.findById(on.stageId).lean();
    await tryPrepareSliderGrids({ issue: on.issue, dependencies: { httpClient } });
    expect(await IssueLabSliderGrid.findOne({ issue: on.issue._id }).lean()).toMatchObject({ status: "unavailable", reason: "calculation_failed" });
    const base = (await getExperimentalLab(on.auth)).base;
    await expect(getTopsisSliderCurve({ ...on.auth, body: { base, criterionId: "x" }, dependencies: { httpClient } }))
      .rejects.toMatchObject({ code: "LAB_CURVE_UNAVAILABLE" });
    expect(httpClient.post).toHaveBeenCalledOnce();
    expect(await IssueStageResult.findById(on.stageId).lean()).toEqual(official);
  });
  it("persists opt-in and its capability in the issue and creation snapshot", async () => {
    const owner = await createConfirmedUser(), expert = await createConfirmedUser();
    const model = await createIssueModel({ usesCriteriaWeights: true, experimentalLabCapability: capability });
    const domain = await createExpressionDomainFixture({ userId: owner._id });
    const info = buildCreateIssueInfo({ selectedModelId: model._id, globalDomainId: domain._id,
      addedExperts: [expert.email], enableExperimentalLab: true,
      criteria: [{ id: "x", name: "Quality", type: "benefit", children: [] },
        { id: "y", name: "Cost", type: "cost", children: [] }],
      criteriaWeightingConfig: { mode: "creatorManual", payload: { weightsByCriterion: { x: .6, y: .4 } } } });
    const prepared = await prepareIssueCreation({ issueInfo: info, ownerUserId: owner._id });
    await persistPreparedIssueCreationInTransaction(prepared);
    const issue = await Issue.findOne({ name: "Example issue" }).lean();
    const snapshot = await IssueStateSnapshot.findOne({ issue: issue._id, snapshotType: "creation" }).lean();
    expect(issue).toMatchObject({ enableExperimentalLab: true, experimentalLabCapability: capability });
    expect(snapshot.state.issue).toMatchObject({ enableExperimentalLab: true, experimentalLabCapability: capability });
    expect(snapshot.state.model.experimentalLabCapability).toEqual(capability);
    expect(await IssueExperimentalLab.countDocuments()).toBe(0);
  });

  it("rejects a forged opt-in and nonboolean values before writing", async () => {
    const owner = await createConfirmedUser(), expert = await createConfirmedUser();
    const model = await createIssueModel({ apiModelKey: "topsis" });
    const domain = await createExpressionDomainFixture({ userId: owner._id });
    const info = buildCreateIssueInfo({ selectedModelId: model._id, globalDomainId: domain._id,
      addedExperts: [expert.email], enableExperimentalLab: true });
    await expect(prepareIssueCreation({ issueInfo: info, ownerUserId: owner._id }))
      .rejects.toMatchObject({ code: "EXPERIMENTAL_LAB_UNSUPPORTED" });
    await expect(prepareIssueCreation({ issueInfo: { ...info, enableExperimentalLab: "true" }, ownerUserId: owner._id }))
      .rejects.toMatchObject({ field: "enableExperimentalLab" });
    expect(await Issue.countDocuments()).toBe(0);
  });
});

describe("finished lab", () => {
  it("prepares bounded variants after the official result without modifying it", async () => {
    const f = await finished(), httpClient = client();
    const originalStage = await IssueStageResult.findById(f.stageId).lean();
    const originalAttempt = await IssueExecutionAttempt.findById(f.attemptId).lean();
    await tryPrepareExperimentalLab({ issue: f.issue, dependencies: { httpClient } });
    const read = await getExperimentalLab(f.auth);
    expect(read).toMatchObject({ status: "ready", showLab: true, canRun: true });
    expect(read.entries.length).toBeGreaterThan(1);
    expect(read.entries.length).toBeLessThanOrEqual(120);
    expect(httpClient.post).toHaveBeenCalled();
    const count = httpClient.post.mock.calls.length;
    const run = await runExperimentalLab({ ...f.auth, body: { base: read.base,
      input: { weights: read.criterionIds.map((criterionId, i) => ({ criterionId, weight: read.entries[1].weights[i] })) } },
      dependencies: { httpClient } });
    expect(run.entry.hash).toBe(read.entries[1].hash);
    expect(httpClient.post).toHaveBeenCalledTimes(count);
    expect(await IssueStageResult.findById(f.stageId).lean()).toEqual(originalStage);
    expect(await IssueExecutionAttempt.findById(f.attemptId).lean()).toEqual(originalAttempt);
    expect(JSON.stringify(read)).not.toContain("numericEvidence");
    expect(JSON.stringify(read)).not.toContain('"matrix"');
  });

  it("does no work when disabled and calculates only on explicit request", async () => {
    const f = await finished(false), httpClient = client();
    await tryPrepareExperimentalLab({ issue: f.issue, dependencies: { httpClient } });
    expect(httpClient.post).not.toHaveBeenCalled();
    expect(await IssueExperimentalLab.countDocuments()).toBe(0);
    const read = await getExperimentalLab(f.auth);
    expect(read).toMatchObject({ status: "disabled", showLab: false });
    const request = { ...f.auth, body: { base: read.base, input: { criterionId: "x", weight: .8 } }, dependencies: { httpClient } };
    const [a, b] = await Promise.all([runExperimentalLab(request), runExperimentalLab(request)]);
    expect(a.entry.hash).toBe(b.entry.hash);
    expect(httpClient.post).toHaveBeenCalledTimes(1);
    await runExperimentalLab(request);
    expect(httpClient.post).toHaveBeenCalledTimes(1);
    expect(await IssueExperimentalLab.countDocuments()).toBe(0);
  });

  it("batches only the selected criterion with Lab off and never creates documents", async () => {
    const f = await finished(false), httpClient = client();
    const read = await getExperimentalLab(f.auth);
    const input = { ...f.auth, body: { base: read.base, criterionId: "x" }, dependencies: { httpClient } };
    const [first, second] = await Promise.all([getCriterionSensitivity(input), getCriterionSensitivity(input)]);
    expect(first.samples).toHaveLength(11);
    expect(first.samples.every((sample) => sample.status === "ready")).toBe(true);
    expect(second.entries).toEqual(first.entries);
    expect(httpClient.post).toHaveBeenCalledTimes(1);
    const payload = httpClient.post.mock.calls[0][1];
    expect(payload.variants.length).toBeLessThanOrEqual(11);
    expect(new Set(payload.variants.map((variant) => variant.hash)).size).toBe(payload.variants.length);
    expect(await IssueExperimentalLab.countDocuments({ issue: f.issue._id })).toBe(0);
    expect(await IssueScenario.countDocuments({ issue: f.issue._id })).toBe(0);
    expect(await IssueExecutionAttempt.countDocuments({ issue: f.issue._id })).toBe(1);
    await expect(getCriterionSensitivity({ ...input, body: { ...input.body, criterionId: "unknown" } }))
      .rejects.toMatchObject({ statusCode: 400 });
    await expect(getCriterionSensitivity({ ...input, body: { ...input.body, base: { ...read.base, snapshotHash: "stale" } } }))
      .rejects.toMatchObject({ statusCode: 409 });
  });

  it("reuses Lab samples, computes missing samples and keeps previews out of persistent storage", async () => {
    const f = await finished(), httpClient = client();
    await tryPrepareExperimentalLab({ issue: f.issue, dependencies: { httpClient } });
    const read = await getExperimentalLab(f.auth);
    const calls = httpClient.post.mock.calls.length;
    const input = { ...f.auth, body: { base: read.base, criterionId: "x" }, dependencies: { httpClient } };
    const samples = await getCriterionSensitivity(input);
    expect(samples.samples.every((sample) => sample.status === "ready")).toBe(true);
    expect(httpClient.post).toHaveBeenCalledTimes(calls);
    const removed = samples.samples.find((sample) => sample.weight === 0.8);
    await IssueExperimentalLab.updateOne({ issue: f.issue._id }, { $pull: { entries: { hash: removed.hash } } });
    const restored = await getCriterionSensitivity(input);
    expect(restored.samples.find((sample) => sample.weight === 0.8).status).toBe("ready");
    expect(httpClient.post).toHaveBeenCalledTimes(calls + 1);
    expect(httpClient.post.mock.calls.at(-1)[1].variants).toHaveLength(1);
    const before = await IssueExperimentalLab.findOne({ issue: f.issue._id }).lean();
    await previewExperimentalLab({ ...input, body: { base: read.base, input: { criterionId: "x", weight: 0.812345 } } });
    expect(await IssueExperimentalLab.findOne({ issue: f.issue._id }).lean()).toEqual(before);
    expect(await IssueScenario.countDocuments({ issue: f.issue._id })).toBe(0);
    expect(await IssueExecutionAttempt.countDocuments({ issue: f.issue._id })).toBe(1);
  });

  it("removes the lab when its issue is deleted", async () => {
    const f = await finished();
    await tryPrepareExperimentalLab({ issue: f.issue, dependencies: { httpClient: client() } });
    await IssueLabSliderGrid.create({ issue: f.issue._id, baseAttempt: f.attemptId,
      baseStageResult: f.stageId, cacheVersion: 1, scopeHash: "a".repeat(64), status: "unavailable" });
    expect(await IssueExperimentalLab.countDocuments({ issue: f.issue._id })).toBe(1);
    await deleteIssueCascade({ issueId: f.issue._id });
    expect(await IssueExperimentalLab.countDocuments({ issue: f.issue._id })).toBe(0);
    expect(await IssueLabSliderGrid.countDocuments({ issue: f.issue._id })).toBe(0);
    expect(await Issue.findById(f.issue._id)).toBeNull();
  });

  it("checks access, hidden issues, stale/cross-issue tokens and the input whitelist", async () => {
    const f = await finished(), other = await finished(), stranger = await createConfirmedUser();
    const read = await getExperimentalLab(f.auth);
    await expect(getExperimentalLab({ ...f.auth, userId: stranger._id })).rejects.toMatchObject({ statusCode: 403 });
    await Participation.create({ issue: f.issue._id, expert: stranger._id, invitationStatus: "accepted" });
    await expect(getExperimentalLab({ ...f.auth, userId: stranger._id })).resolves.toMatchObject({ canRun: true });
    await ExitUserIssue.create({ issue: f.issue._id, user: stranger._id, hidden: true });
    await expect(getExperimentalLab({ ...f.auth, userId: stranger._id })).rejects.toMatchObject({ statusCode: 403 });
    await expect(runExperimentalLab({ ...other.auth, body: { base: read.base, input: { criterionId: "x", weight: .8 } } }))
      .rejects.toMatchObject({ statusCode: 409, code: "LAB_BASE_STALE" });
    await expect(runExperimentalLab({ ...f.auth, body: { base: { ...read.base, snapshotHash: "old" },
      input: { criterionId: "x", weight: .8 } } })).rejects.toMatchObject({ statusCode: 409 });
    await expect(runExperimentalLab({ ...f.auth, body: { base: read.base,
      input: { criterionId: "x", weight: .8, scores: [1] } } })).rejects.toMatchObject({ statusCode: 400 });
    await IssueExecutionAttempt.updateOne({ _id: f.attemptId }, { $set: { "application.status": "pending" } });
    await expect(getExperimentalLab(f.auth)).rejects.toMatchObject({ code: "LAB_BASE_UNAVAILABLE" });
  });

  it("degrades and notifies without changing the official result", async () => {
    const f = await finished(), httpClient = { post: vi.fn(async () => { throw new Error("transport"); }) };
    const stage = await IssueStageResult.findById(f.stageId).lean();
    await expect(tryPrepareExperimentalLab({ issue: f.issue, dependencies: { httpClient } })).resolves.toBeUndefined();
    expect(await getExperimentalLab(f.auth)).toMatchObject({ status: "unavailable", showLab: false });
    expect(await Notification.countDocuments({ issue: f.issue._id, type: "experimentalLabDegraded" })).toBe(1);
    expect(await IssueStageResult.findById(f.stageId).lean()).toEqual(stage);
    await tryPrepareExperimentalLab({ issue: f.issue, dependencies: { httpClient } });
    expect(await Notification.countDocuments({ issue: f.issue._id, type: "experimentalLabDegraded" })).toBe(1);
  });

  it("keeps completed variants and notifies when a later batch fails", async () => {
    const f = await finished();
    const expanded = structuredClone(evidence);
    expanded.base.criterionIds.push("w");
    expanded.base.directions.push("max");
    expanded.base.weights.push(0);
    for (const row of expanded.base.matrix) row.push(0);
    for (const row of expanded.weightedMatrix) row.push(0);
    expanded.positiveIdeal.push(0);
    expanded.negativeIdeal.push(0);
    await IssueStageResult.updateOne({ _id: f.stageId }, { $set: { "result.rawOutput.numericEvidence": expanded } });
    await IssueExecutionAttempt.updateOne({ _id: f.attemptId }, { $set: {
      "normalizedResult.rawOutput.numericEvidence": expanded,
      "request.body.context.criteria": expanded.base.criterionIds.map((id, i) => ({ id, type: expanded.base.directions[i] })),
      "request.body.modelParameters.weights.w": 0,
    } });
    const httpClient = client(), post = httpClient.post.getMockImplementation();
    httpClient.post.mockImplementationOnce(post).mockRejectedValue(new Error("transport"));
    await tryPrepareExperimentalLab({ issue: f.issue, dependencies: { httpClient } });
    expect(httpClient.post).toHaveBeenCalledTimes(2);
    const read = await getExperimentalLab(f.auth);
    expect(read).toMatchObject({ status: "partial", showLab: true, reason: "calculation_failed" });
    expect(read.entries.length).toBe(31);
    expect(await Notification.countDocuments({ issue: f.issue._id, type: "experimentalLabDegraded" })).toBe(1);
    expect((await IssueStageResult.findById(f.stageId).lean()).result.rawOutput.numericEvidence).toEqual(expanded);
  });

  it.each([false, true])("isolates ad hoc runs and deduplicates only within the actor with Lab %s", async (enabled) => {
    const f = await finished(enabled), firstExpert = await createConfirmedUser(), secondExpert = await createConfirmedUser();
    const outsider = await createConfirmedUser();
    await Participation.create([firstExpert, secondExpert].map((expert) => ({
      issue: f.issue._id, expert: expert._id, invitationStatus: "accepted",
    })));
    if (enabled) await tryPrepareExperimentalLab({ issue: f.issue, dependencies: { httpClient: client() } });
    const read = await getExperimentalLab(f.auth);
    const before = await IssueExperimentalLab.findOne({ issue: f.issue._id }).lean();
    let resolve;
    const gate = new Promise((r) => { resolve = r; });
    const httpClient = client(), post = httpClient.post.getMockImplementation();
    httpClient.post.mockImplementation(async (...args) => { await gate; return post(...args); });
    const request = { ...f.auth, body: { base: read.base, input: { criterionId: "x", weight: .812345 } }, dependencies: { httpClient } };
    const first = runExperimentalLab(request);
    await vi.waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
    const duplicate = runExperimentalLab(request);
    const second = runExperimentalLab({ ...request, userId: firstExpert._id });
    const third = runExperimentalLab({ ...request, userId: secondExpert._id });
    await vi.waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(3));
    await expect(runExperimentalLab({ ...request, userId: outsider._id })).rejects.toMatchObject({ statusCode: 403 });
    resolve();
    const results = await Promise.all([first, duplicate, second, third]);
    expect(results.every((result) => result.entry.hash === results[0].entry.hash)).toBe(true);
    expect((await runExperimentalLab(request)).entry.hash).toBe(results[0].entry.hash);
    expect(httpClient.post).toHaveBeenCalledTimes(3);
    expect(await IssueExperimentalLab.findOne({ issue: f.issue._id }).lean()).toEqual(before);
    if (enabled) {
      // A legacy ad hoc entry has no recorded owner and must never be exposed as official.
      await IssueExperimentalLab.updateOne({ issue: f.issue._id }, { $push: { entries: results[0].entry } });
      expect((await getExperimentalLab(f.auth)).entries.some((entry) => entry.hash === results[0].entry.hash)).toBe(false);
    }
  });
});
