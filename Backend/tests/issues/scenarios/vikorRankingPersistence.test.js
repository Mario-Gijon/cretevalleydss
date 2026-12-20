import { describe, expect, it } from "vitest";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { buildIssueModelExecutionResult } from "../../../modules/issues/modelExecution/buildIssueModelExecutionResult.js";
import { serializePhaseResults } from "../../../modules/issues/finished/finishedPayload/serializers/serializePhaseResults.js";
import { isValidVikorRankingEvidence } from "../../../modules/issues/modelExecution/validateVikorRankingEvidence.js";

const ids = ["a", "b", "c", "d", "e"];
const fixture = (ranks, scores) => {
  const alternativeIds = ids.slice(0, ranks.length);
  const collective_ranking = alternativeIds.map((_, i) => i).sort((a, b) => ranks[a] - ranks[b]);
  const leaders = collective_ranking.filter((i) => ranks[i] === 1);
  const last = collective_ranking.filter((i) => ranks[i] === Math.max(...ranks));
  const status = leaders.length === ranks.length ? "no-discrimination" : leaders.length > 1 ? "shared-lead" : "ranked";
  const vikorRanking = { version: 1, status, ranks, alternativeIds,
    leaderIds: status === "no-discrimination" ? [] : leaders.map((i) => alternativeIds[i]),
    lastIds: status === "no-discrimination" ? [] : last.map((i) => alternativeIds[i]),
    leaderIndices: status === "no-discrimination" ? [] : leaders,
    lastIndices: status === "no-discrimination" ? [] : last };
  return {
    rankedAlternatives: collective_ranking.map((i) => ({ alternativeId: alternativeIds[i], name: alternativeIds[i],
      rank: ranks[i], score: scores[i] })),
    collectiveEvaluations: {}, plotsGraphic: {}, consensusMeasure: null,
    rawOutput: { vikorRanking, collective_ranking, collective_scores: scores },
  };
};
const issue = { apiModelKey: "vikor", apiEndpoint: { path: "/vikor" } };
const build = (result, model = issue) => buildIssueModelExecutionResult({
  issue: model, result, message: "ok", structureKey: "alternativeCriteriaMatrix",
});

describe("new VIKOR ranking persistence contract", () => {
  it.each([
    [[1, 1], [.5, .5], "no-discrimination"],
    [[1, 1, 3], [1, 1, 0], "shared-lead"],
    [[1, 2, 2], [1, 0, 0], "ranked"],
    [[1, 1, 3, 4, 4], [1, 1, .5, 0, 0], "shared-lead"],
    [[1, 2, 3], [1, .9999999999999, 0], "ranked"],
  ])("preserves versioned ranks through the stage schema and finished serializer", (ranks, scores, status) => {
    const input = fixture(ranks, scores);
    expect(isValidVikorRankingEvidence(input)).toBe(true);
    const result = build(input);
    const doc = new IssueStageResult({
      _id: "111111111111111111111111", issue: "222222222222222222222222",
      stage: "alternativeEvaluation", consensusPhase: 0,
      result: { standardResult: { rankedAlternatives: result.rankedAlternatives,
        collectiveEvaluations: result.collectiveEvaluations, plotsGraphic: result.plotsGraphic,
        consensusMeasure: result.consensusMeasure },
        modelExecution: result.modelExecution, rawOutput: result.rawOutput },
    });
    expect(doc.validateSync()).toBeUndefined();
    const [serialized] = serializePhaseResults({
      phaseResults: [JSON.parse(JSON.stringify(doc.toObject()))],
      alternatives: input.rawOutput.vikorRanking.alternativeIds.map((id) => ({ id, name: id })),
    });
    expect(serialized.rawOutput.vikorRanking.status).toBe(status);
    expect(serialized.rawOutput.vikorRanking).toEqual(input.rawOutput.vikorRanking);
    expect(serialized.rankedAlternatives.map((x) => x.rank)).toEqual(ranks);
  });
  it("rejects malformed evidence and leaves other models and old v1 contracts unchanged", () => {
    const input = fixture([1, 1, 3], [1, 1, 0]);
    const bad = structuredClone(input); bad.rawOutput.vikorRanking.leaderIds = ["a"];
    expect(() => build(bad)).toThrow(/Invalid VIKOR ranking evidence/);
    expect(() => build(input, { ...issue, apiModelKey: "topsis" })).toThrow(/ordered/);
    const historical = structuredClone(input); delete historical.rawOutput.vikorRanking;
    expect(() => build(historical)).toThrow(/ordered/);
    expect(() => build(historical, { ...issue, inputContractVersion: 2 })).not.toThrow();
  });
});
