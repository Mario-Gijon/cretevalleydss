import { beforeEach, describe, expect, it, vi } from "vitest";
import evidence from "./fixtures/numeric-evidence.json";

const mocks = vi.hoisted(() => ({ issue: null, stage: null, attempt: null, access: vi.fn(),
  getIssue: vi.fn(), stageFind: vi.fn(), attemptFind: vi.fn(), write: vi.fn() }));
vi.mock("../../../modules/issues/shared/queries.js", () => ({
  getIssueByIdOrThrow: mocks.getIssue, assertUserCanAccessIssue: mocks.access,
}));
vi.mock("../../../models/IssueStageResults.js", () => ({ IssueStageResult: { findOne: mocks.stageFind } }));
vi.mock("../../../models/IssueExecutionAttempts.js", () => ({ IssueExecutionAttempt: { findOne: mocks.attemptFind } }));
vi.mock("../../../modules/issues/notifications/createWorkflowNotification.js", () => ({ createWorkflowNotification: vi.fn() }));
vi.mock("../../../modules/issues/experimentalLab/sliderGridRepository.js", () => ({ readSliderGrid: vi.fn().mockResolvedValue(null) }));
vi.mock("../../../modules/issues/experimentalLab/labRepository.js", () => ({
  baseEntry: (base) => ({ ...base.vector, weights: base.baseWeights, ...base.baseOutcome }),
  initializeLab: mocks.write, claimVariants: mocks.write, finishClaim: mocks.write,
  releaseClaim: mocks.write, renewClaim: mocks.write, setLabStatus: mocks.write, readLab: mocks.write,
}));
import { getTopsisSliderCurve, loadOfficialLabBase } from "../../../modules/issues/experimentalLab/experimentalLabService.js";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.issue = { _id: "issue", model: "model", apiModelKey: "topsis", active: false, currentStage: "finished",
    consensusPhase: 0, experimentalLabCapability: { version: 1, contract: "topsisNumericWeightsV1" } };
  mocks.stage = { _id: "stage", executionAttempt: "attempt", result: {
    modelExecution: { apiModelKey: "topsis" }, rawOutput: { numericEvidence: evidence },
  } };
  mocks.attempt = { _id: "attempt", modelContext: { modelId: "model", apiModelKey: "topsis" },
    request: { body: { context: { issue: { id: "issue", inputContractVersion: 2 },
      criteria: evidence.base.criterionIds.map((id, i) => ({ id, type: evidence.base.directions[i] })),
      alternatives: evidence.base.alternativeIds.map((id) => ({ id })) },
    modelParameters: { weights: Object.fromEntries(evidence.base.criterionIds.map((id, i) => [id, evidence.base.weights[i]])) } } },
    normalizedResult: { rawOutput: { numericEvidence: evidence } } };
  mocks.getIssue.mockResolvedValue(mocks.issue);
  mocks.access.mockImplementation(async ({ userId }) => { if (userId !== "owner") throw Error("forbidden"); });
  mocks.stageFind.mockReturnValue({ lean: async () => mocks.stage });
  mocks.attemptFind.mockReturnValue({ lean: async () => mocks.attempt });
});

describe("read-only slider service authorization", () => {
  it("checks access and the exact snapshot before using the shared batch cache", async () => {
    const base = await loadOfficialLabBase(mocks.issue);
    const httpClient = { post: vi.fn(async (_url, body) => ({ data: { success: true, data: {
      version: 1, variants: body.variants.map(({ hash }) => ({ hash, scores: evidence.scores,
        ranking: evidence.ranking, ranks: evidence.ranks, discriminates: evidence.discriminates })),
    } } })) };
    const request = { issueId: "issue", userId: "owner", body: { base: base.token, criterionId: "x" }, dependencies: { httpClient } };
    const [a, b] = await Promise.all([getTopsisSliderCurve(request), getTopsisSliderCurve(request)]);
    expect(a).toEqual(b); expect(a.samples).toHaveLength(101);
    expect(httpClient.post).toHaveBeenCalledOnce();
    await expect(getTopsisSliderCurve({ ...request, userId: "other" })).rejects.toThrow("forbidden");
    await expect(getTopsisSliderCurve({ ...request, body: { ...request.body, base: { ...base.token, snapshotHash: "old" } } }))
      .rejects.toMatchObject({ statusCode: 409 });
    await expect(getTopsisSliderCurve({ ...request, body: { ...request.body, criterionId: "missing" } }))
      .rejects.toMatchObject({ code: "LAB_INPUT_INVALID" });
    expect(httpClient.post).toHaveBeenCalledOnce();
    expect(mocks.write).not.toHaveBeenCalled();
  });

  it("rejects unfinished or mismatched official attempts without calculating", async () => {
    const base = await loadOfficialLabBase(mocks.issue);
    const httpClient = { post: vi.fn() };
    const request = { issueId: "issue", userId: "owner", body: { base: base.token, criterionId: "x" }, dependencies: { httpClient } };
    mocks.issue.active = true;
    await expect(getTopsisSliderCurve(request)).rejects.toThrow();
    mocks.issue.active = false;
    mocks.attempt.modelContext.apiModelKey = "other";
    await expect(getTopsisSliderCurve(request)).rejects.toMatchObject({ statusCode: 409 });
    expect(httpClient.post).not.toHaveBeenCalled(); expect(mocks.write).not.toHaveBeenCalled();
  });
});
