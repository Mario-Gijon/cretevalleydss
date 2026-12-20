import { describe, expect, it } from "vitest";

import { buildDashboardData } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/buildFinishedIssueDashboardData.js";

const payload = {
  alternatives: [{ id: "a", name: "Alternative A" }, { id: "b", name: "Alternative B" }],
  criteria: { nodes: [{ id: "parent", isLeaf: false }, { id: "leaf-a", isLeaf: true }, { id: "leaf-b", isLeaf: true }] },
  participants: [{ expert: { id: "e1", name: "Expert One" } }],
  participantHistory: { records: [
    { expert: { id: "e1", name: "Expert One" }, participated: true },
    { expert: { id: "e2", name: "Expert Two" }, participated: true },
  ], summary: { total: 2, participated: 2 } },
  models: { base: { name: "Base Model" } },
};

const execution = (ranking, modelName = "Scenario Model") => ({
  model: { name: modelName },
  standardizedOutput: { rankedAlternatives: ranking },
});

const buildPerformanceFinding = (scores) => {
  const alternatives = scores.map((_, index) => ({ id: `alternative-${index}`, name: `Alternative ${index + 1}` }));
  const ranking = scores.map((score, index) => ({ alternativeId: `alternative-${index}`, score }));
  const data = buildDashboardData({ payload: { ...payload, alternatives }, selectedExecution: execution(ranking) });
  return data.findings.find(({ kind }) => kind === "overview");
};

describe("buildDashboardData summary view model", () => {
  it("builds canonical counts, including leaf criteria and historical experts", () => {
    const data = buildDashboardData({ payload, selectedExecution: execution([]) });
    expect(data.issueSummary).toEqual({ alternativesCount: 2, criteriaCount: 2, expertsCount: 2, modelName: "Scenario Model" });
  });

  it("normalizes the complete selected execution ranking and selected model", () => {
    const ranking = Array.from({ length: 15 }, (_, index) => ({ alternativeId: `a${index}`, rank: index + 1, score: index }));
    const alternatives = ranking.map((item) => ({ id: item.alternativeId, name: `Alternative ${item.alternativeId}` }));
    const data = buildDashboardData({ payload: { ...payload, alternatives }, selectedExecution: execution(ranking, "Selected model") });
    expect(data.issueSummary.modelName).toBe("Selected model");
    expect(data.result.ranking).toHaveLength(15);
    expect(data.result.ranking[14]).toMatchObject({ position: 15, name: "Alternative a14", formattedScore: "14" });
  });

  it("falls back to the base model name and reports a simple empty state for a missing ranking", () => {
    const data = buildDashboardData({ payload, selectedExecution: { standardizedOutput: { rankedAlternatives: [] } } });
    expect(data.issueSummary.modelName).toBe("Base Model");
    expect(data.result).toEqual({ available: false, unavailableReason: "No final result is available.", ranking: [] });
    expect(data.findings).toEqual([]);
  });

  it("creates structured narrative findings for one alternative without inventing a last place", () => {
    const data = buildDashboardData({
      payload: { ...payload, alternatives: [{ id: "a", name: "Solo" }] },
      selectedExecution: execution([{ alternativeId: "a", score: 4 }]),
    });
    expect(data.findings).toEqual([
      {
        kind: "winner",
        title: "Recommended alternative",
        headline: "Solo",
        text: "Solo is the top-ranked option as the only alternative, with a final score of 4.",
      },
      {
        kind: "overview",
        title: "Performance overview",
        items: ["Final scores range from 4 to 4 across 1 alternative."],
      },
    ]);
  });

  it("builds factual winner, score difference/range, and last-place findings", () => {
    const data = buildDashboardData({ payload, selectedExecution: execution([
      { alternativeId: "a", score: 3.0744 }, { alternativeId: "b", score: 2.9454 },
    ]) });
    expect(data.findings).toEqual([
      {
        kind: "winner",
        title: "Recommended alternative",
        headline: "Alternative A",
        text: "Alternative A is the top-ranked option among the 2 alternatives, with a final score of 3.0744.",
      },
      {
        kind: "overview",
        title: "Performance overview",
        items: [
          "The gap between the top two alternatives is 0.1290.",
          "Final scores range from 2.9454 to 3.0744 across 2 alternatives.",
        ],
      },
      {
        kind: "last",
        title: "Lower-ranked alternative",
        headline: "Alternative B",
        text: "Alternative B is the lowest-ranked of the 2 alternatives, with a final score of 2.9454.",
      },
    ]);
  });

  it("adds a one-decimal share of the observed range for a normal five-item ranking", () => {
    const finding = buildPerformanceFinding([3.0744, 2.9454, 2.8, 2.6, 2.5169]);
    expect(finding.items[0]).toBe("The gap between the top two alternatives is 0.1290, representing 23.1% of the total spread between the highest and lowest scores.");
    expect(finding.items[1]).toBe("Final scores range from 2.5169 to 3.0744 across 5 alternatives.");
  });

  it("keeps the absolute gap only for exactly two alternatives", () => {
    const finding = buildPerformanceFinding([3.0744, 2.9454]);
    expect(finding.items[0]).toBe("The gap between the top two alternatives is 0.1290.");
    expect(finding.items[0]).not.toContain("%");
  });

  it("omits contextual percentage when the observed range is zero", () => {
    const finding = buildPerformanceFinding([4.5, 4.5, 4.5]);
    expect(finding.items[0]).toBe("The gap between the top two alternatives is 0.0000.");
    expect(finding.items[0]).not.toContain("%");
  });

  it.each([
    ["missing score", [3.5, 3, null, 2]],
    ["non-finite score", [3.5, 3, Number.POSITIVE_INFINITY]],
  ])("omits contextual percentage when the ranking has a %s", (_label, scores) => {
    const finding = buildPerformanceFinding(scores);
    expect(finding.items[0]).toBe("The gap between the top two alternatives is 0.5000.");
    expect(finding.items[0]).not.toContain("%");
  });

  it("does not report a score difference when either score is missing or non-numeric", () => {
    for (const scores of [[null, 2], ["bad", 2]]) {
      const data = buildDashboardData({ payload, selectedExecution: execution([
        { alternativeId: "a", score: scores[0] }, { alternativeId: "b", score: scores[1] },
      ]) });
      expect(data.findings.map(({ kind }) => kind)).toEqual(["winner", "last"]);
      expect(data.findings[0].text).toBe("Alternative A is the top-ranked option among the 2 alternatives.");
    }

    const unavailableLastScore = buildDashboardData({ payload, selectedExecution: execution([
      { alternativeId: "a", score: 2 }, { alternativeId: "b", score: null },
    ]) });
    expect(unavailableLastScore.findings[1].text).toBe("Alternative B is the lowest-ranked of the 2 alternatives.");
  });
});

describe("numeric TOPSIS findings from the selected execution", () => {
  const findings = (prefix) => ["tradeoff", "reference-balance", "sensitivity"].map((kind) => ({
    kind, title: kind, text: prefix + " " + kind,
  }));
  const withAnalysis = (key, rows, { phase = 2, apiModelKey = "topsis" } = {}) => ({
    executionKey: key,
    stageAnalyses: { alternativeEvaluation: { apiModelKey, analysis: { facts: { sourcePhase: phase, keyFindings: rows } } } },
  });
  const forRun = (key, apiModelKey = "topsis") => ({
    ...execution([{ alternativeId: "a", score: 0.8, rank: 1 }, { alternativeId: "b", score: 0.6, rank: 2 }]),
    key, sourcePhase: 2, model: { technical: { apiModelKey } },
  });

  it("uses only the selected execution's stored findings", () => {
    const source = { ...payload, resultsAnalysis: { executions: [withAnalysis("base", findings("Base")), withAnalysis("scenario", findings("Scenario"))] } };
    expect(buildDashboardData({ payload: source, selectedExecution: forRun("base") }).findings).toEqual(findings("Base"));
    expect(buildDashboardData({ payload: source, selectedExecution: forRun("scenario") }).findings).toEqual(findings("Scenario"));
  });

  it.each([
    ["no snapshot", []],
    ["different phase", [withAnalysis("base", findings("Old"), { phase: 1 })]],
    ["duplicate text", [withAnalysis("base", findings("Broken").map((row) => ({ ...row, text: "Same text" })))]],
  ])("returns three distinct, honest fallback cards for %s", (_, executions) => {
    const data = buildDashboardData({ payload: { ...payload, resultsAnalysis: { executions } }, selectedExecution: forRun("base") });
    expect(data.findings).toHaveLength(3);
    expect(new Set(data.findings.map(({ text }) => text)).size).toBe(3);
    expect(data.findings[1].title).toBe("Supporting detail unavailable");
  });

  it("does not apply the numeric plugin findings to another model", () => {
    const source = { ...payload, resultsAnalysis: { executions: [withAnalysis("base", findings("Numeric"))] } };
    expect(buildDashboardData({ payload: source, selectedExecution: forRun("base", "topsis_2tuple") }).findings[0].kind).toBe("winner");
  });
});
