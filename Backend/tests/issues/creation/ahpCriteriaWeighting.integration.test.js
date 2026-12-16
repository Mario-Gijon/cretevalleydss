import { describe, expect, it, vi } from "vitest";
import { Criterion } from "../../../models/Criteria.js";
import { Alternative } from "../../../models/Alternatives.js";
import { Issue } from "../../../models/Issues.js";
import { IssueStateSnapshot } from "../../../models/IssueStateSnapshots.js";
import { Participation } from "../../../models/Participations.js";
import { computeIssueEvaluationStage } from "../../../modules/issues/computation/index.js";
import { submitIssueEvaluation } from "../../../modules/issues/evaluations/index.js";
import { prepareIssueCreation } from "../../../modules/issues/creation/createIssue.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import {
  buildCreateIssueInfo, createConfirmedUser, createExpressionDomainFixture,
  createIssueModel, prepareAndPersistIssueCreation, persistPreparedIssueCreationInTransaction,
} from "../../setup/fixtures.js";
import { setupMongoDbTestHooks } from "../../setup/database.js";

setupMongoDbTestHooks();

const comparisons = [
  { criterionId: "quality", comparedCriterionId: "cost", value: 3 },
];
const mockClient = () => ({ post: vi.fn(async (_url, request) => {
  const ids = request.context.criteria.map(({ id }) => id);
  const weights = { [ids[0]]: 0.75, [ids[1]]: 0.25 };
  return { status: 200, data: { success: true, data: {
    message: "Computed", consensusMeasure: null, weightsByCriterion: weights,
    collectiveEvaluations: { weightsByCriterion: weights, expertDiagnosticsByExpert: {
      "creator@local": { consistencyRatio: null, consistencyStatus: "not_applicable" },
    } }, rawOutput: {},
  } } };
}) });

describe("AHP creator issue creation", () => {
  it("prepares without executing and persists remapped weights for a synthetic issue", async () => {
    const owner = await createConfirmedUser();
    const expert = await createConfirmedUser();
    const issueModel = await createIssueModel({ usesCriteriaWeights: true });
    const weightingModel = await createIssueModel({
      modelKind: "criteriaWeighting", visibleInIssueCreation: false, visibleInCriteriaWeighting: true,
      supportsCreatorCriteriaWeighting: true, supportsExpertCriteriaWeighting: true,
      apiModelKey: "ahp_criteria_weights", apiEndpoint: { method: "POST", path: "/ahp_criteria_weights" },
      evaluationStructureKey: "criteriaPairwiseAHP",
    });
    const domain = await createExpressionDomainFixture({ userId: owner._id });
    const criteria = [
      { id: "quality", name: "Quality", type: "benefit", children: [] },
      { id: "cost", name: "Cost", type: "cost", children: [] },
    ];
    const httpClient = mockClient();
    const issueInfo = buildCreateIssueInfo({
      selectedModelId: issueModel._id, globalDomainId: domain._id, addedExperts: [expert.email],
      criteria, criteriaWeightingConfig: {
        mode: "creatorApiModel", criteriaWeightingModelId: String(weightingModel._id),
        payload: { comparisons },
      },
    });
    const prepared = await prepareIssueCreation({
      issueInfo, ownerUserId: owner._id, httpClient,
      decisionModelsServiceBaseUrl: "https://dms.example.test/",
    });
    expect(httpClient.post).not.toHaveBeenCalled();
    expect(await Issue.countDocuments()).toBe(0);
    await persistPreparedIssueCreationInTransaction(prepared);
    expect(httpClient.post).toHaveBeenCalledTimes(1);
    expect(httpClient.post.mock.calls[0][0]).toBe("https://dms.example.test/ahp_criteria_weights");
    const attempt = await IssueExecutionAttempt.findOne({ scope: "issueCreation" }).lean();
    expect(attempt.response.unwrappedBody.collectiveEvaluations.expertDiagnosticsByExpert)
      .toHaveProperty("creator@local");
    const issue = await Issue.findOne({ name: "Example issue" }).lean();
    const snapshot = await IssueStateSnapshot.findOne({ issue: issue._id, snapshotType: "creation" }).lean();
    const leaves = await Criterion.find({ issue: issue._id, isLeaf: true }).sort({ position: 1 }).lean();
    expect(issue.currentStage).toBe("alternativeEvaluation");
    const weights = snapshot.state.criteriaWeighting.weightsByCriterionId;
    expect(weights).toEqual({ [String(leaves[0]._id)]: 0.75, [String(leaves[1]._id)]: 0.25 });
    expect(issue.modelParameters.weights).toEqual(weights);
    const finalRequest = httpClient.post.mock.calls[0][1];
    expect(finalRequest.evaluations[0].payload.comparisons).toEqual([{
      criterionId: String(leaves[0]._id), comparedCriterionId: String(leaves[1]._id), value: 3,
    }]);

    const alternatives = await Alternative.find({ issue: issue._id }).sort({ position: 1 }).lean();
    await Participation.updateOne({ issue: issue._id, expert: expert._id }, {
      $set: { invitationStatus: "accepted", entryStage: "alternativeEvaluation", entryPhase: 0 },
    });
    const matrix = Object.fromEntries(alternatives.map((alternative, index) => [
      String(alternative._id), Object.fromEntries(leaves.map((leaf) => [String(leaf._id), 8 - index * 3])),
    ]));
    await submitIssueEvaluation({ issueId: issue._id, userId: expert._id, stage: "alternativeEvaluation", payload: matrix });
    httpClient.post.mockImplementationOnce(async () => ({ status: 200, data: { success: true, data: {
      rankedAlternatives: alternatives.map((alternative, index) => ({
        alternativeId: String(alternative._id), name: alternative.name, score: 8 - index * 3, rank: index + 1,
      })),
      collectiveEvaluations: matrix, plotsGraphic: {}, consensusMeasure: null, rawOutput: {},
    } } }));
    await computeIssueEvaluationStage({
      issueId: issue._id, userId: owner._id, stage: "alternativeEvaluation", httpClient,
      decisionModelsServiceBaseUrl: "https://dms.example.test/",
    });
    expect(httpClient.post.mock.calls[1][1].modelParameters.weights).toEqual(weights);
    expect((await Issue.findById(issue._id).lean()).currentStage).toBe("finished");
  });

  it("weights a verified GIS criterion using the same creator contract", async () => {
    const publicationId = "c7a39d4d-0f09-4e87-aac2-a67a1fd84625";
    const source = { provider: "cretevalley-gis", publicationId, criterionId: "mean-elevation" };
    const owner = await createConfirmedUser();
    const expert = await createConfirmedUser();
    const issueModel = await createIssueModel({ usesCriteriaWeights: true });
    const weightingModel = await createIssueModel({
      modelKind: "criteriaWeighting", visibleInIssueCreation: false, visibleInCriteriaWeighting: true,
      supportsCreatorCriteriaWeighting: true, supportsExpertCriteriaWeighting: true,
      apiModelKey: "ahp_criteria_weights", apiEndpoint: { method: "POST", path: "/ahp_criteria_weights" },
      evaluationStructureKey: "criteriaPairwiseAHP",
    });
    const domain = await createExpressionDomainFixture({ userId: owner._id });
    const httpClient = mockClient();
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("GIS_INTEGRATION_ENABLED", "true");
    vi.stubEnv("GIS_SERVICE_URL", "http://gis-fixture.test");
    vi.stubEnv("GIS_SERVICE_TOKEN", "a".repeat(64));
    const fetchGis = vi.fn(async () => new Response(JSON.stringify({
      id: publicationId,
      criteria: [{ id: "mean-elevation", name: "Mean elevation", unit: "m" }],
      comparison: { alternatives: [] },
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchGis);
    try {
      await prepareAndPersistIssueCreation({
        issueInfo: buildCreateIssueInfo({
          selectedModelId: issueModel._id, globalDomainId: domain._id, addedExperts: [expert.email],
          criteria: [
            { id: "quality", name: "Quality", type: "benefit", children: [] },
            { id: "cost", name: "Mean elevation", type: "cost", children: [], gisSource: source, gisEvaluationMode: "expert" },
          ],
          criteriaWeightingConfig: {
            mode: "creatorApiModel", criteriaWeightingModelId: String(weightingModel._id), payload: { comparisons },
          },
        }),
        ownerUserId: owner._id, httpClient, decisionModelsServiceBaseUrl: "https://dms.example.test/",
      });
      const issue = await Issue.findOne({ name: "Example issue" }).lean();
      const leaves = await Criterion.find({ issue: issue._id, isLeaf: true }).sort({ position: 1 }).lean();
      expect(fetchGis).toHaveBeenCalledTimes(1);
      expect(httpClient.post.mock.calls[0][1].evaluations[0].payload.comparisons).toEqual([{
        criterionId: String(leaves[0]._id), comparedCriterionId: String(leaves[1]._id), value: 3,
      }]);
      expect(issue.modelParameters.weights).toEqual({ [String(leaves[0]._id)]: 0.75, [String(leaves[1]._id)]: 0.25 });
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

});

describe("Creator weighting follows the original creation lifecycle", () => {
  const criteria = [
    { id: "quality", name: "Quality", type: "benefit", children: [] },
    { id: "cost", name: "Cost", type: "cost", children: [] },
  ];
  const cases = [
    {
      key: "bwm", structure: "bestWorstCriteria", endpoint: "/bwm",
      payload: {
        bestCriterionId: "quality", worstCriterionId: "cost",
        bestToOthers: { quality: 1, cost: 3 }, othersToWorst: { quality: 3, cost: 1 },
      },
      check: (payload, ids) => {
        expect(payload).toEqual({
          bestCriterionId: ids[0], worstCriterionId: ids[1],
          bestToOthers: { [ids[0]]: 1, [ids[1]]: 3 },
          othersToWorst: { [ids[0]]: 3, [ids[1]]: 1 },
        });
      },
      incomplete: { bestCriterionId: "", worstCriterionId: "", bestToOthers: { quality: "", cost: "" }, othersToWorst: { quality: "", cost: "" } },
    },
    {
      key: "preference", structure: "criteriaPreferenceOrder", endpoint: "/preference",
      payload: { criterionOrder: ["quality", "cost"] },
      check: (payload, ids) => expect(payload).toEqual({ criterionOrder: ids }),
      incomplete: { criterionOrder: ["quality"] },
    },
  ];

  const setup = async (fixture, payload = fixture.payload) => {
    const owner = await createConfirmedUser();
    const expert = await createConfirmedUser();
    const issueModel = await createIssueModel({ usesCriteriaWeights: true });
    const weightingModel = await createIssueModel({
      modelKind: "criteriaWeighting", visibleInIssueCreation: false, visibleInCriteriaWeighting: true,
      supportsCreatorCriteriaWeighting: true, supportsExpertCriteriaWeighting: true,
      apiModelKey: fixture.key, apiEndpoint: { method: "POST", path: fixture.endpoint },
      evaluationStructureKey: fixture.structure,
    });
    const domain = await createExpressionDomainFixture({ userId: owner._id });
    return {
      owner, issueInfo: buildCreateIssueInfo({
        selectedModelId: issueModel._id, globalDomainId: domain._id, addedExperts: [expert.email],
        criteria, criteriaWeightingConfig: {
          mode: "creatorApiModel", criteriaWeightingModelId: String(weightingModel._id), payload,
        },
      }),
    };
  };

  it.each(cases)("$key executes only when the issue is created", async (fixture) => {
    const { owner, issueInfo } = await setup(fixture);
    const httpClient = mockClient();
    const prepared = await prepareIssueCreation({
      issueInfo, ownerUserId: owner._id, httpClient,
      decisionModelsServiceBaseUrl: "http://dms.internal:7000",
    });
    expect(httpClient.post).not.toHaveBeenCalled();
    expect(await Issue.countDocuments()).toBe(0);
    await persistPreparedIssueCreationInTransaction(prepared);
    const issue = await Issue.findOne({ name: "Example issue" }).lean();
    const leaves = await Criterion.find({ issue: issue._id, isLeaf: true }).sort({ position: 1 }).lean();
    const ids = leaves.map(({ _id }) => String(_id));
    expect(httpClient.post).toHaveBeenCalledTimes(1);
    const [url, request] = httpClient.post.mock.calls[0];
    expect(url).toBe(`http://dms.internal:7000${fixture.endpoint}`);
    fixture.check(request.evaluations[0].payload, ids);
    expect(request.context.criteria.map(({ id }) => id)).toEqual(ids);
    expect(issue.modelParameters.weights).toEqual({ [ids[0]]: 0.75, [ids[1]]: 0.25 });
  });

  it.each(cases)("$key rejects incomplete preferences before calling DMS", async (fixture) => {
    const { owner, issueInfo } = await setup(fixture, fixture.incomplete);
    const httpClient = mockClient();
    await expect(prepareIssueCreation({ issueInfo, ownerUserId: owner._id, httpClient })).rejects.toThrow();
    expect(httpClient.post).not.toHaveBeenCalled();
    expect(await Issue.countDocuments()).toBe(0);
  });

  it.each(["transport", "negative", "missing", "extra", "zero"])(
    "rolls back creation for %s output", async (failure) => {
      const fixture = cases[1];
      const { owner, issueInfo } = await setup(fixture);
      const httpClient = { post: vi.fn(async (_url, request) => {
        if (failure === "transport") throw new Error("DMS unavailable");
        const [first, second] = request.context.criteria.map(({ id }) => id);
        const weightsByCriterion = failure === "negative" ? { [first]: -1, [second]: 2 }
          : failure === "missing" ? { [first]: 1 }
          : failure === "extra" ? { [first]: 1, [second]: 1, extra: 1 }
          : { [first]: 0, [second]: 0 };
        return { status: 200, data: { success: true, data: { weightsByCriterion } } };
      }) };
      const prepared = await prepareIssueCreation({ issueInfo, ownerUserId: owner._id, httpClient });
      expect(httpClient.post).not.toHaveBeenCalled();
      await expect(persistPreparedIssueCreationInTransaction(prepared)).rejects.toThrow();
      expect(httpClient.post).toHaveBeenCalledTimes(1);
      expect(await Issue.countDocuments()).toBe(0);
      expect(await Criterion.countDocuments()).toBe(0);
    }
  );
});
