import { describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { IssueScenario } from "../../../models/IssueScenarios.js";
import { IssueResultsAnalysis } from "../../../models/IssueResultsAnalyses.js";
import { Issue } from "../../../models/Issues.js";
import { Participation } from "../../../models/Participations.js";
import { getIssueScenariosPayload, getScenarioByIdPayload } from "../../../modules/issues/scenarios/buildScenarioPayloads.js";
import { removeIssueScenario } from "../../../modules/issues/scenarios/removeIssueScenario.js";
import { getOrGenerateFinishedIssueExecutionAnalysis, reloadFinishedIssueExecutionAnalyses, listPersistedIssueExecutionAnalyses } from "../../../modules/issues/resultsAnalysis/finishedIssueExecutionAnalysis.js";
import { loadFinishedIssueData } from "../../../modules/issues/finished/finishedPayload/loaders/loadFinishedIssueData.js";
import { serializeResultsAnalysis } from "../../../modules/issues/finished/finishedPayload/serializers/serializeResultsAnalysis.js";
import { persistScenarioRuns } from "../../../modules/issues/scenarios/persistScenarioRuns.js";
import { getAdminIssuesListPayload } from "../../../modules/admin/issueReads/getAdminIssuesListPayload.js";
import { getIssueAdminDetailPayload } from "../../../modules/admin/issueReads/getIssueAdminDetailPayload.js";
import { createConfirmedUser, createIssueFixture, createIssueModel, createIssueCriteriaFixture,
  createIssueExpressionDomainSnapshotFixture } from "../../setup/fixtures.js";
import { setupMongoDbTestHooks } from "../../setup/database.js";

setupMongoDbTestHooks();
const id = (value) => String(value?._id ?? value?.id ?? value);

async function fixture(lab) {
  const [owner, first, second, outsider] = await Promise.all(
    ["creator", "first", "second", "outsider"].map((name) => createConfirmedUser({ email: name + "@privacy.test" }))
  );
  const model = await createIssueModel();
  const issue = await createIssueFixture({ ownerId: owner._id, modelId: model._id,
    active: false, currentStage: "finished", enableExperimentalLab: lab,
    experimentalLabCapability: { version: 1, contract: "topsisNumericWeightsV1" } });
  await Participation.create([first, second].map((expert) => ({ issue: issue._id, expert: expert._id, invitationStatus: "accepted" })));
  const scenarios = [];
  for (const actor of [owner, first, second]) {
    const scenario = await IssueScenario.create({ issue: issue._id, createdBy: actor._id, targetModel: model._id,
      name: "private " + actor.email, config: { parameterOverrides: { marker: actor.email } },
      phaseResults: [{ phase: 0, requestSnapshot: { marker: actor.email }, result: {
        standardResult: { marker: actor.email }, modelExecution: {}, rawOutput: {},
      }, execution: { attemptId: new mongoose.Types.ObjectId(), startedAt: new Date(), completedAt: new Date() } }] });
    await IssueResultsAnalysis.create({ issue: issue._id, executionKey: id(scenario), executionType: "scenario",
      scenario: scenario._id, scenarioOwner: actor._id, privacyVersion: 1,
      genericAnalysis: { marker: actor.email }, generatedAt: new Date() });
    scenarios.push(scenario);
  }
  await IssueResultsAnalysis.create({ issue: issue._id, executionKey: "base", executionType: "base",
    genericAnalysis: { marker: "official" }, generatedAt: new Date() });
  // Simulate unverified historical documents without changing any persisted owner.
  const unowned = new mongoose.Types.ObjectId(), invalidOwner = new mongoose.Types.ObjectId();
  await IssueScenario.collection.insertOne({ _id: unowned, issue: issue._id,
    targetModel: model._id, name: "unowned", phaseResults: [] });
  await IssueScenario.collection.insertOne({ _id: invalidOwner, issue: issue._id, createdBy: "invalid",
    targetModel: model._id, name: "invalid owner", phaseResults: [] });
  return { owner, first, second, outsider, issue, scenarios, unowned, invalidOwner };
}

describe.each([false, true])("private scenario access with Lab %s", (lab) => {
  it("scopes list, direct reads, embedded results, analyses and deletion to the actor", async () => {
    const f = await fixture(lab);
    for (const [index, actor] of [f.owner, f.first, f.second].entries()) {
      const own = f.scenarios[index];
      const input = { issueId: f.issue._id, userId: actor._id };
      expect((await getIssueScenariosPayload(input)).scenarios.map(id)).toEqual([id(own)]);
      expect((await getScenarioByIdPayload({ scenarioId: own._id, userId: actor._id })).scenario.id).toBe(id(own));
      const loaded = await loadFinishedIssueData({ issue: f.issue, userId: actor._id });
      expect(loaded.scenarios.map(id)).toEqual([id(own)]);
      const analysis = serializeResultsAnalysis({ analyses: loaded.resultsAnalyses, scenarios: loaded.scenarios, userId: actor._id });
      expect(analysis.executions.map((entry) => entry.executionKey)).toEqual(["base", id(own)]);
      expect((await listPersistedIssueExecutionAnalyses(input)).map((entry) => entry.executionKey).sort()).toEqual(["base", id(own)].sort());
      for (const other of f.scenarios.filter((scenario) => id(scenario) !== id(own))) {
        await expect(getScenarioByIdPayload({ scenarioId: other._id, userId: actor._id })).rejects.toMatchObject({ statusCode: 404 });
        await expect(removeIssueScenario({ scenarioId: other._id, userId: actor._id })).rejects.toMatchObject({ statusCode: 404 });
        await expect(getOrGenerateFinishedIssueExecutionAnalysis({ ...input, executionKey: id(other) })).rejects.toMatchObject({ statusCode: 400 });
      }
    }
    await expect(getIssueScenariosPayload({ issueId: f.issue._id, userId: f.outsider._id })).rejects.toMatchObject({ statusCode: 403 });
    await expect(getScenarioByIdPayload({ scenarioId: f.scenarios[0]._id, userId: f.outsider._id })).rejects.toMatchObject({ statusCode: 404 });
    for (const scenarioId of [f.unowned, f.invalidOwner]) {
      await expect(getScenarioByIdPayload({ scenarioId, userId: f.owner._id })).rejects.toMatchObject({ statusCode: 404 });
      await expect(removeIssueScenario({ scenarioId, userId: f.owner._id })).rejects.toMatchObject({ statusCode: 404 });
    }
    const requestAnalysis = vi.fn();
    await expect(reloadFinishedIssueExecutionAnalyses({ issueId: f.issue._id, userId: f.owner._id,
      executionKeys: ["base", id(f.scenarios[1])], requestAnalysis })).rejects.toMatchObject({ statusCode: 400 });
    expect(requestAnalysis).not.toHaveBeenCalled();
    await removeIssueScenario({ scenarioId: f.scenarios[1]._id, userId: f.first._id });
    expect(await IssueScenario.countDocuments({ issue: f.issue._id, createdBy: f.first._id })).toBe(0);
    expect(await IssueScenario.countDocuments({ issue: f.issue._id, createdBy: f.second._id })).toBe(1);
    expect(await Issue.findById(f.issue._id).lean()).toMatchObject({ active: false });
  });

  it("withholds unmarked historical analyses and replaces them only after owner regeneration", async () => {
    const f = await fixture(lab), scenario = f.scenarios[1], input = { issueId: f.issue._id, userId: f.first._id };
    await IssueResultsAnalysis.updateOne({ issue: f.issue._id, executionKey: id(scenario) },
      { $unset: { scenarioOwner: "", privacyVersion: "" }, $set: { genericAnalysis: { marker: "legacy" } } });
    expect((await listPersistedIssueExecutionAnalyses(input)).map((entry) => entry.executionKey)).toEqual(["base"]);
    const requestAnalysis = vi.fn(async () => ({ marker: "regenerated" }));
    const generated = await getOrGenerateFinishedIssueExecutionAnalysis({ ...input, executionKey: id(scenario),
      historyBuilder: async (args) => { expect(args).toMatchObject({ scenarioActorId: f.first._id, scenarioId: id(scenario) }); return {}; },
      analysisContextBuilder: () => ({}),
      executionProjector: () => ({ analysisContext: { rounds: [{ phase: 0, selectedExecution: { modelContext: { apiModelKey: "test" } } }] } }),
      requestAnalysis, requestModelAnalysis: async () => ({ marker: "model" }),
    });
    expect(generated.genericAnalysis).toEqual({ marker: "regenerated" });
    expect(requestAnalysis).toHaveBeenCalledOnce();
    expect((await listPersistedIssueExecutionAnalyses(input)).map((entry) => entry.executionKey)).toContain(id(scenario));
    expect((await listPersistedIssueExecutionAnalyses({ issueId: f.issue._id, userId: f.owner._id }))
      .map((entry) => entry.executionKey)).not.toContain(id(scenario));
  });

  it("limits administrative scenario counts and details to the authorized actor", async () => {
    const f = await fixture(lab);
    const domain = await createIssueExpressionDomainSnapshotFixture({ issueId: f.issue._id });
    await createIssueCriteriaFixture({ issueId: f.issue._id, expressionDomainId: domain._id });
    for (const [actor, expected] of [[f.owner, f.scenarios[0]], [f.first, f.scenarios[1]], [f.outsider, null]]) {
      const { issue } = await getIssueAdminDetailPayload({ issueId: f.issue._id, userId: actor._id });
      expect(issue.scenarios.map(id)).toEqual(expected ? [id(expected)] : []);
      const list = await getAdminIssuesListPayload({ userId: actor._id });
      expect(list.issues.find((entry) => entry.id === id(f.issue)).metrics.scenarios).toBe(expected ? 1 : 0);
    }
  });

  it("rejects foreign ownership and unowned persistence before writing", async () => {
    const f = await fixture(lab);
    await expect(persistScenarioRuns({ actorId: f.first._id, fields: {
      issue: f.issue._id, createdBy: f.owner._id,
    }, runs: [] })).rejects.toMatchObject({ statusCode: 403 });
    await expect(persistScenarioRuns({ actorId: f.outsider._id, fields: {
      issue: f.issue._id, createdBy: f.outsider._id,
    }, runs: [] })).rejects.toMatchObject({ statusCode: 403 });
    await expect(persistScenarioRuns({ actorId: f.first._id, fields: {
      issue: f.issue._id, createdBy: f.first._id,
    }, runs: [{ executionAttempt: { _id: new mongoose.Types.ObjectId() } }] })).rejects.toMatchObject({ statusCode: 403 });
  });
});
