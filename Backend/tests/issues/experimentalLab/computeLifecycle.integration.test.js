import { describe, expect, it, vi } from "vitest";
import evidence from "./fixtures/numeric-evidence.json";
import { Alternative } from "../../../models/Alternatives.js";
import { Criterion } from "../../../models/Criteria.js";
import { Issue } from "../../../models/Issues.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { IssueExperimentalLab } from "../../../models/IssueExperimentalLabs.js";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { Notification } from "../../../models/Notifications.js";
import { Participation } from "../../../models/Participations.js";
import { computeIssueEvaluationStage } from "../../../modules/issues/computation/index.js";
import { prepareIssueCreation } from "../../../modules/issues/creation/createIssue.js";
import { submitIssueEvaluation } from "../../../modules/issues/evaluations/index.js";
import { setupMongoDbTestHooks } from "../../setup/database.js";
import { buildCreateIssueInfo, createConfirmedUser, createExpressionDomainFixture,
  createIssueModel, persistPreparedIssueCreationInTransaction } from "../../setup/fixtures.js";

vi.mock("../../../modules/issues/resultsAnalysis/index.js", async (original) => ({
  ...await original(), tryGenerateFinishedIssueExecutionAnalysis: vi.fn(async () => null),
}));
setupMongoDbTestHooks();

async function readyIssue(enabled) {
  const owner = await createConfirmedUser(), expert = await createConfirmedUser();
  const model = await createIssueModel({ usesCriteriaWeights: true,
    experimentalLabCapability: { version: 1, contract: "topsisNumericWeightsV1" } });
  const domain = await createExpressionDomainFixture({ userId: owner._id });
  const info = buildCreateIssueInfo({ selectedModelId: model._id, globalDomainId: domain._id,
    addedExperts: [expert.email], enableExperimentalLab: enabled,
    alternatives: ["A", "B", "C"].map((name) => ({ name })),
    criteria: [
      { id: "x", name: "Quality", type: "benefit", children: [] },
      { id: "y", name: "Cost", type: "cost", children: [] },
      { id: "z", name: "Capacity", type: "benefit", children: [] },
    ],
    criteriaWeightingConfig: { mode: "creatorManual", payload: { weightsByCriterion: { x: .4, y: .35, z: .25 } } },
  });
  const prepared = await prepareIssueCreation({ issueInfo: info, ownerUserId: owner._id });
  await persistPreparedIssueCreationInTransaction(prepared);
  const issue = await Issue.findOne({ name: "Example issue" });
  const alternatives = await Alternative.find({ issue: issue._id }).sort({ position: 1 });
  const criteria = await Criterion.find({ issue: issue._id, isLeaf: true }).sort({ position: 1 });
  await Participation.updateOne({ issue: issue._id, expert: expert._id }, {
    $set: { invitationStatus: "accepted", entryStage: "alternativeEvaluation", entryPhase: 0 },
  });
  const payload = Object.fromEntries(alternatives.map((a, i) => [String(a._id),
    Object.fromEntries(criteria.map((c, j) => [String(c._id), evidence.base.matrix[i][j]]))]));
  await submitIssueEvaluation({ issueId: issue._id, userId: expert._id, stage: "alternativeEvaluation", payload });
  return { owner, issue, alternatives, criteria };
}

describe("official finalization and experimental preparation", () => {
  it.each([
    { enabled: false, fail: false, status: null },
    { enabled: true, fail: false, status: "ready" },
    { enabled: true, fail: true, status: "unavailable" },
  ])("finalizes the official result with lab enabled=$enabled and failure=$fail", async ({ enabled, fail, status }) => {
    const { owner, issue, alternatives, criteria } = await readyIssue(enabled);
    let observedCommitted = false;
    const httpClient = { post: vi.fn(async (url, payload) => {
      if (url.endsWith("/experimental-lab/topsis")) {
        const saved = await Issue.findById(issue._id).lean();
        const stage = await IssueStageResult.findOne({ issue: issue._id, stage: "alternativeEvaluation" }).lean();
        const attempt = await IssueExecutionAttempt.findById(stage.executionAttempt).lean();
        observedCommitted = saved.currentStage === "finished" && !saved.active
          && attempt.application.status === "applied" && String(attempt.application.entityId) === String(stage._id);
        if (fail) throw new Error("transport failure");
        return { status: 200, data: { success: true, data: { version: 1, variants: payload.variants.map(({ hash }) => ({
          hash, scores: evidence.scores, ranking: evidence.ranking, ranks: evidence.ranks,
          discriminates: evidence.discriminates,
        })) } } };
      }
      const numericEvidence = structuredClone(evidence);
      numericEvidence.base.alternativeIds = alternatives.map((a) => String(a._id));
      numericEvidence.base.criterionIds = criteria.map((c) => String(c._id));
      return { status: 200, data: { success: true, data: {
        rankedAlternatives: evidence.ranking.map((i, index) => ({ alternativeId: String(alternatives[i]._id),
          name: alternatives[i].name, score: evidence.scores[i], rank: index + 1 })),
        collectiveEvaluations: {}, plotsGraphic: {}, consensusMeasure: null, rawOutput: { numericEvidence },
      } } };
    }) };
    const result = await computeIssueEvaluationStage({ issueId: issue._id, userId: owner._id,
      stage: "alternativeEvaluation", httpClient, decisionModelsServiceBaseUrl: "http://models.test" });
    expect(result.currentStage).toBe("finished");
    const saved = await Issue.findById(issue._id).lean();
    expect(saved).toMatchObject({ currentStage: "finished", active: false });
    const stage = await IssueStageResult.findOne({ issue: issue._id, stage: "alternativeEvaluation" }).lean();
    const attempt = await IssueExecutionAttempt.findById(stage.executionAttempt).lean();
    expect(attempt.application.status).toBe("applied");
    expect(stage.result.rawOutput.numericEvidence).toEqual(attempt.normalizedResult.rawOutput.numericEvidence);
    const lab = await IssueExperimentalLab.findOne({ issue: issue._id }).lean();
    expect(lab?.status ?? null).toBe(status);
    if (enabled) expect(observedCommitted).toBe(true);
    else expect(httpClient.post).toHaveBeenCalledTimes(1);
    expect(await Notification.countDocuments({ issue: issue._id, type: "experimentalLabDegraded" })).toBe(fail ? 1 : 0);
  });
});
