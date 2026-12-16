import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ stage: null }));
vi.mock("../models/IssueStageResults.js", () => ({
  IssueStageResult: { findOne: () => ({ lean: async () => mocks.stage }) },
}));
vi.mock("../modules/issues/shared/ordering.js", () => ({
  getOrderedLeafCriteriaDb: async () => [{ _id: "c", name: "Area", type: "benefit", evaluationMode: "objective" }],
}));

import { serializeGisDecisionResult } from "../modules/gisIntegration/serializeGisDecisionResult.js";

const issue = {
  _id: "issue", inputContractVersion: 2, active: false, currentStage: "finished",
  modelParameters: { weights: { c: 1 } }, gisIntegration: { criteria: [] },
};
const alternatives = [{ id: "a" }, { id: "b" }];

describe("saved GIS decision diagnostics", () => {
  beforeEach(() => {
    mocks.stage = { result: {
      standardResult: { rankedAlternatives: alternatives.map(({ id }) => ({
        alternativeId: id, name: id, score: 0.5, rank: 1,
      })) },
      rawOutput: { discriminates: false, privateEvaluations: [] },
    } };
  });

  it("preserves the saved non-discrimination flag without exposing private evaluations", async () => {
    const result = await serializeGisDecisionResult({ issue, alternatives });
    expect(result.discriminates).toBe(false);
    expect(result.ranking.map(({ rank }) => rank)).toEqual([1, 1]);
    expect(result).not.toHaveProperty("privateEvaluations");
  });

  it("keeps historical results unchanged and omits unavailable diagnostics", async () => {
    expect(await serializeGisDecisionResult({ issue: { ...issue, inputContractVersion: undefined }, alternatives })).toBeNull();
    mocks.stage.result.rawOutput = {};
    expect(await serializeGisDecisionResult({ issue, alternatives })).not.toHaveProperty("discriminates");
  });
});
