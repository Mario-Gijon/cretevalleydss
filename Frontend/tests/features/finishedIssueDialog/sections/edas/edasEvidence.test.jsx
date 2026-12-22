import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import FinalResultRanking from "../../../../../src/features/finishedIssueDialog/sections/dashboard/components/FinalResultRanking.jsx";
import { selectRankingDecoration } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/selectRankingDecoration.js";
import { selectEdasKeyFindings } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/selectEdasKeyFindings.js";
import { edasGeneralAnalysis } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/edasGeneralAnalysis.js";
import { validNumericSamples } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/NumericWeightSensitivity.jsx";
import { buildAlternativeRelationshipsHeatmap } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/buildAlternativeRelationshipsHeatmap.js";
import { selectDeclaredKeyFindings } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/selectDeclaredKeyFindings.js";
import { compareVisualizationScales } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/compareVisualizationScales.js";
import AnalyticalGraph from "../../../../../src/components/analyticalGraphs/AnalyticalGraph.jsx";
import { MODEL_VISUALIZATION_READING_GUIDES } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/visualizationReadingGuides.js";

function fixture() {
  const ids = ["A","B","C"], scores = [1,.7,0], ranks = [1,2,3], order = [0,1,2];
  const evidence = { version: 1, alternativeIds: ids, criterionIds: ["x","y"], directions: ["max","min"],
    weights: [.6,.4], exactScores: ["1/1","7/10","0/1"], ranks, status: "ranked",
    leaderIndices: [0], lastIndices: [2], leaderIds: ["A"], lastIds: ["C"] };
  const ranking = ids.map((id,i) => ({ id, name: id, score: scores[i], position: ranks[i] }));
  const execution = { key: "base", sourcePhase: 0, model: { technical: { apiModelKey: "edas" } },
    rawOutput: { edasRanking: evidence, collective_scores: scores, a_s: scores, collective_ranking: order,
      collective_matrix: [[8,5],[6,4],[4,6]] } };
  return { ranking, execution };
}

describe("EDAS evidence presentation", () => {
  it("uses exact ranks and neutral fallback for unverified history", () => {
    const { ranking, execution } = fixture();
    const decoration = selectRankingDecoration({}, execution, ranking);
    expect(decoration).toEqual({ allTied: false, leaderIds: ["A"], lastIds: ["C"] });
    render(<FinalResultRanking ranking={ranking} decoration={decoration} />);
    expect(within(screen.getByRole("table", { name: "Final ranking" })).getAllByRole("row").slice(1)
      .map((r) => r.getAttribute("data-ranking-tone"))).toEqual(["green","blue","red"]);
    execution.rawOutput.edasRanking.exactScores[1] = "1/1";
    expect(selectRankingDecoration({}, execution, ranking).neutral).toBe(true);
    delete execution.rawOutput.edasRanking;
    expect(selectRankingDecoration({}, execution, ranking).neutral).toBe(true);
  });
  it("preserves partial and complete ties without rounding scores into ties", () => {
    const { ranking, execution } = fixture(), e = execution.rawOutput.edasRanking;
    execution.rawOutput.collective_scores[1] = 1; ranking[1].score = 1; ranking[1].position = 1; ranking[2].position = 3;
    e.exactScores[1] = "1/1"; e.ranks = [1,1,3]; e.status = "shared-lead";
    e.leaderIndices = [0,1]; e.leaderIds = ["A","B"];
    expect(selectRankingDecoration({}, execution, ranking).leaderIds).toEqual(["A","B"]);
    execution.rawOutput.collective_scores = execution.rawOutput.a_s = [.5,.5,.5];
    ranking.forEach((r) => { r.score = .5; r.position = 1; });
    Object.assign(e, { exactScores: ["1/2","1/2","1/2"], ranks: [1,1,1], status: "no-discrimination",
      leaderIndices: [], lastIndices: [], leaderIds: [], lastIds: [] });
    expect(selectRankingDecoration({}, execution, ranking).allTied).toBe(true);
  });
  it("requires phase-matched findings and avoids unsupported historical claims", () => {
    const { execution, ranking } = fixture();
    const cards = ["balance","protection","criterion"].map((kind) => ({ kind, title: kind, text: kind }));
    const payload = { resultsAnalysis: { executions: [{ executionKey: "base", stageAnalyses: {
      alternativeEvaluation: { apiModelKey: "edas", analysis: { facts: {
        interpretationFormat: "edas-report-v1", sourcePhase: 0, keyFindings: cards } } } } }] } };
    expect(selectEdasKeyFindings(payload, execution)).toEqual(cards);
    execution.sourcePhase = 1;
    expect(selectEdasKeyFindings(payload, execution)).toHaveLength(3);
    const generic = { interpretation: "### Overall outcome\n\nA won.\n\n### Alternative relationships\n\nA is closest.\n\n### Participation records\n\nThree submitted.",
      visualizations: [{ type: "alternativeRelationships" }, { type: "expertCollective" }] };
    delete execution.rawOutput.edasRanking;
    const fallback = edasGeneralAnalysis(generic, { ...execution, ranking });
    expect(fallback.interpretation).not.toMatch(/won|closest/);
    expect(fallback.visualizations).toEqual([{ type: "expertCollective" }]);
  });
  it("validates the official sample and accepts explicit undefined gaps", () => {
    const facts = { attemptId: "a", items: [{ id: "A", score: 1, rank: 1 }, { id: "B", score: .7, rank: 2 }] };
    const data = { version: 1, criterionId: "x", alternativeIds: ["A","B"],
      base: { executionAttemptId: "a", snapshotHash: "0".repeat(64) },
      samples: Array.from({ length: 101 }, (_, i) => ({ weight: i / 100, status: i ? "valid" : "undefined",
        scores: i ? [1,.7] : null, ranks: i ? [1,2] : null })) };
    expect(validNumericSamples(data, { id: "x", weight: .6 }, facts, "edas")).toBe(true);
    data.samples[60].scores[1] = .6;
    expect(validNumericSamples(data, { id: "x", weight: .6 }, facts, "edas")).toBe(false);
    expect(MODEL_VISUALIZATION_READING_GUIDES["edas-average-distances"].text).toMatch(/lower costs/);
  });
  it("keeps square relationship values and missing pairs separate from ordinal ranks", () => {
    const phase = { phase: 0, alternatives: ["A", "B", "C"].map((id, i) => ({ alternativeId: id, name: id, rank: i < 2 ? 1 : 3 })),
      pairs: [{ leftAlternativeId: "A", rightAlternativeId: "B", relativeSeparation: 0 },
        { leftAlternativeId: "A", rightAlternativeId: "C", relativeSeparation: 1 }] };
    const matrix = buildAlternativeRelationshipsHeatmap(phase);
    expect(matrix.data.values).toEqual([[0, 0, 1], [0, 0, null], [1, null, 0]]);
    expect(matrix.hasMissingPairs).toBe(true);
  });
  it("accepts up to three distinct findings for the selected phase", () => {
    const cards = [{ kind: "balance", title: "Balance", text: "One finding." }];
    const execution = { key: "base", sourcePhase: 2 };
    const payload = { resultsAnalysis: { executions: [{ executionKey: "base", stageAnalyses: {
      alternativeEvaluation: { analysis: { facts: { sourcePhase: 2, keyFindingsVersion: 1, keyFindings: cards } } },
    } }] } };
    expect(selectDeclaredKeyFindings(payload, execution)).toEqual(cards);
    cards.push({ kind: "other", title: "Other", text: "One finding." });
    expect(selectDeclaredKeyFindings(payload, execution)).toEqual([]);
    execution.sourcePhase = 3;
    expect(selectDeclaredKeyFindings(payload, execution)).toEqual([]);
  });
  it("renders one guide and Info with an accessible signed-distance table", async () => {
    const descriptor = { descriptorVersion: 1, id: "edas-average-distances", key: "edas-average-distances",
      stage: "alternativeEvaluation", type: "heatmap", title: "Distance from the average",
      description: "Positive distances are favorable, including lower costs.",
      info: { details: "Zero is at the average. A dash means no weighted distance." },
      scale: { kind: "diverging", center: 0 }, controls: [], data: {
        rows: [{ key: "a", label: "Alpha" }, { key: "b", label: "Beta" }],
        columns: [{ key: "c", label: "Cost" }, { key: "d", label: "Constant" }], values: [[.2, null], [-.2, null]],
      } };
    const { container } = render(<AnalyticalGraph visualization={descriptor} dataView="analysis" />);
    expect(container.querySelectorAll("[data-analysis-chart-heading]")).toHaveLength(1);
    expect(screen.getAllByTestId("visualization-reading-guide")).toHaveLength(1);
    const table = screen.getByRole("table", { name: "Distance from the average" });
    expect(within(table).getByText("0.2")).toBeInTheDocument();
    expect(within(table).getByText("-0.2")).toBeInTheDocument();
    const info = screen.getByRole("button", { name: "About Distance from the average" });
    fireEvent.click(info);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/Zero is at the average/);
  });
  it("keeps three execution-specific distance scales independent", () => {
    const entries = [1, 2, 3].map(n => ({ execution: { key: `run-${n}`, modelApiKey: "edas" },
      visualization: { descriptorVersion: 1, key: "edas-weighted-distances", type: "bar", scale: { kind: "score", min: 0 },
        data: { categories: ["A"], series: [{ key: "sp", values: [n] }] } } }));
    const compared = compareVisualizationScales({ executions: entries.map(e => e.execution), entries });
    expect(compared.warning).toMatch(/independently/);
    expect(compared.entries.map(e => e.visualization.data.series[0].values[0])).toEqual([1, 2, 3]);
  });
});
