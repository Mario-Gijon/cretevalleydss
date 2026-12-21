import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  issue: vi.fn(), access: vi.fn(), stage: vi.fn(), attempt: vi.fn(), base: vi.fn(), grid: vi.fn(), post: vi.fn(),
}));
vi.mock("../../../modules/issues/shared/queries.js", () => ({
  getIssueByIdOrThrow: mocks.issue, assertUserCanAccessIssue: mocks.access,
}));
vi.mock("../../../models/IssueStageResults.js", () => ({ IssueStageResult: { findOne: mocks.stage } }));
vi.mock("../../../models/IssueExecutionAttempts.js", () => ({ IssueExecutionAttempt: { findOne: mocks.attempt } }));
vi.mock("../../../modules/issues/experimentalLab/vikorStrategyContract.js", async importOriginal => ({
  ...await importOriginal(), makeVikorBaseContract: mocks.base,
}));
vi.mock("../../../modules/issues/experimentalLab/sliderGridRepository.js", () => ({ readSliderGrid: mocks.grid }));

import { loadVikorBase, readVikorWeightSensitivity } from "../../../modules/issues/experimentalLab/vikorStrategyService.js";

const token = { version: 1, stageResultId: "s", executionAttemptId: "a".repeat(24), modelId: "m", snapshotHash: "b".repeat(64) };
const query = { criterionId: "c1", executionAttemptId: token.executionAttemptId, snapshotHash: token.snapshotHash };
const issue = { _id: "i", model: "m", ownerId: "owner", active: false, currentStage: "finished",
  apiModelKey: "vikor", evaluationStructureKey: "alternativeCriteriaMatrix", apiEndpoint: { path: "/vikor" },
  enableExperimentalLab: false, experimentalLabCapability: { version: 1, contract: "vikorNumericWeightsV1" } };
const stage = { _id: "s", executionAttempt: token.executionAttemptId,
  result: { modelExecution: { apiModelKey: "vikor", structureKey: "alternativeCriteriaMatrix" } } };
const attempt = { modelContext: { modelId: "m", apiModelKey: "vikor", apiEndpointPath: "/vikor" },
  request: { apiEndpointPath: "/vikor", method: "POST" } };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.issue.mockResolvedValue({ ...issue });
  mocks.access.mockResolvedValue(undefined);
  mocks.stage.mockReturnValue({ lean: async () => stage });
  mocks.attempt.mockReturnValue({ lean: async () => attempt });
  mocks.base.mockReturnValue({ token, officialV: .5, alternativeIds: ["a","b"],
    evidence: { base: { criterionIds: ["c1","c2"], weights: [.35,.65] },
      official: { flow_q: [[1,.2],[2,.8]], vikorRanking: { ranks: [1,2] } } } });
  mocks.grid.mockResolvedValue(null);
  mocks.post.mockResolvedValue({ data: { success: true, data: { version: 1, criterionId: "c1", v: .5,
    samples: [...new Set([...Array.from({ length: 11 }, (_, i) => i/10), .35])].sort((a,b) => a-b)
      .map(weight => ({ weight, scores: [.2,.8], ranks: [1,2] })) } } });
});
const read = () => readVikorWeightSensitivity({ issueId: "i", userId: "reader", query }, { httpClient: { post: mocks.post } });

describe("VIKOR read-only weight policy", () => {
  it.each([false, true])("reads with Lab enabled %s without granting Lab when off", async enabled => {
    mocks.issue.mockResolvedValue({ ...issue, enableExperimentalLab: enabled });
    await expect(read()).resolves.toMatchObject({ base: token, v: .5 });
    expect(mocks.access).toHaveBeenCalledOnce();
    expect(mocks.grid).toHaveBeenCalledTimes(enabled ? 1 : 0);
    expect(mocks.post).toHaveBeenCalledOnce();
    if (!enabled) await expect(loadVikorBase({ issueId: "i", userId: "reader" }, true)).rejects.toMatchObject({ code: "LAB_UNSUPPORTED" });
  });
  it("rejects unauthorized and obsolete snapshots before calculation", async () => {
    mocks.access.mockRejectedValueOnce(Object.assign(new Error("Forbidden"), { statusCode: 403 }));
    await expect(read()).rejects.toMatchObject({ statusCode: 403 });
    await expect(readVikorWeightSensitivity({ issueId: "i", userId: "reader", query: { ...query, snapshotHash: "0".repeat(64) } },
      { httpClient: { post: mocks.post } })).rejects.toMatchObject({ statusCode: 409 });
    mocks.attempt.mockReturnValue({ lean: async () => null });
    await expect(read()).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.post).not.toHaveBeenCalled();
  });
  it("rejects wrong models and extra client values", async () => {
    mocks.issue.mockResolvedValue({ ...issue, apiModelKey: "waspas" });
    await expect(read()).rejects.toMatchObject({ code: "LAB_UNSUPPORTED" });
    await expect(readVikorWeightSensitivity({ issueId: "i", userId: "reader", query: { ...query, q: [0,1] } }))
      .rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.post).not.toHaveBeenCalled();
  });
});
