import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import FinalResultRanking from "../../../../../src/features/finishedIssueDialog/sections/dashboard/components/FinalResultRanking.jsx";
import { selectRankingDecoration } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/selectRankingDecoration.js";
import { selectBordaKeyFindings } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/selectBordaKeyFindings.js";
import { MODEL_VISUALIZATION_READING_GUIDES } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/visualizationReadingGuides.js";

function fixture() {
  const ids = ["A", "B", "C", "D"], scores = [9, 10, 7, 4], order = [1, 0, 2, 3];
  const evidence = { version: 1, status: "strict", alternativeIds: ids,
    criterionIds: ["quality", "cost", "access"], retainedCriterionIds: ["quality", "cost", "access"],
    directions: ["max", "min", "max"], scores, order,
    points: [[4, 3, 2], [3, 4, 3], [2, 1, 4], [1, 2, 1]] };
  const ranking = order.map((i, p) => ({ id: ids[i], name: ids[i], score: scores[i], position: p + 1 }));
  const execution = { key: "base", sourcePhase: 0, model: { technical: { apiModelKey: "borda" } },
    rawOutput: { bordaRanking: evidence, collective_scores: scores, collective_ranking: order } };
  return { ranking, execution };
}

describe("Borda verified presentation", () => {
  it("decorates only strictly ordered verified point totals", () => {
    const { ranking, execution } = fixture();
    const decoration = selectRankingDecoration({}, execution, ranking);
    expect(decoration).toEqual({ allTied: false, leaderIds: ["B"], lastIds: ["D"] });
    render(<FinalResultRanking ranking={ranking} decoration={decoration} />);
    const rows = within(screen.getByRole("table", { name: "Final ranking" })).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.getAttribute("data-ranking-tone"))).toEqual(["green", "blue", "blue", "red"]);
  });
  it.each(["legacy", "criterion-ties", "shared-points", "invalid-points", "invalid-order"])(
    "leaves %s evidence undecorated", (caseName) => {
      const { ranking, execution } = fixture();
      const evidence = execution.rawOutput.bordaRanking;
      if (caseName === "legacy") delete execution.rawOutput.bordaRanking;
      else if (caseName === "invalid-points") evidence.points[0][0] = 2;
      else if (caseName === "invalid-order") evidence.order[0] = 0;
      else evidence.status = caseName;
      const decoration = selectRankingDecoration({}, execution, ranking);
      expect(decoration).toEqual({ neutral: true, leaderIds: [], lastIds: [] });
      render(<FinalResultRanking ranking={ranking} decoration={decoration} />);
      const rows = within(screen.getByRole("table", { name: "Final ranking" })).getAllByRole("row").slice(1);
      expect(rows.map((row) => row.getAttribute("data-ranking-tone"))).toEqual(["neutral", "neutral", "neutral", "neutral"]);
      expect(rows[0]).not.toHaveAccessibleName(/leading|tied|intermediate/);
    });
  it("uses only phase-matched findings and keeps legacy limitations explicit", () => {
    const { execution } = fixture();
    const cards = ["tradeoff", "gap", "strength"].map((kind) => ({ kind, title: kind, text: kind }));
    const payload = { resultsAnalysis: { executions: [{ executionKey: "base", stageAnalyses: {
      alternativeEvaluation: { apiModelKey: "borda", analysis: {
        facts: { interpretationFormat: "borda-report-v1", sourcePhase: 0, keyFindings: cards },
      } },
    } }] } };
    expect(selectBordaKeyFindings(payload, execution)).toEqual(cards);
    cards.pop();
    expect(selectBordaKeyFindings(payload, execution)).toEqual(cards);
    cards.splice(0);
    expect(selectBordaKeyFindings(payload, execution)).toEqual([]);
    execution.sourcePhase = 1;
    const fallback = selectBordaKeyFindings(payload, execution);
    expect(fallback).toHaveLength(1);
    expect(fallback[0].text).toMatch(/does not verify/);
    expect(new Set(fallback.map((c) => c.text)).size).toBe(1);
  });
  it("explains the point chart without treating it as expert ballots", () => {
    const guide = MODEL_VISUALIZATION_READING_GUIDES["borda-criterion-points"].text;
    expect(guide).toMatch(/more points mean a better position/i);
    expect(guide).toMatch(/raw evaluation gaps do not change points/i);
  });
});

import { bordaGeneralAnalysis } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/bordaGeneralAnalysis.js";

describe("Borda generic analysis safeguards", () => {
  const generic = {
    interpretation: "### Overall outcome\n\nB finished first.\n\n### Alternative relationships\n\nA and B are closest.\n\n### Participation records\n\nFour people submitted.",
    visualizations: ["alternativeRelationships", "rankingEvolution", "rankingStability", "rankingAgreement", "expertCollective"].map((type) => ({ type })),
  };
  it("removes repeated outcome for a verified result", () => {
    const { execution, ranking } = fixture();
    const result = bordaGeneralAnalysis(generic, { ...execution, ranking });
    expect(result.interpretation).not.toMatch(/finished first/);
    expect(result.interpretation).toMatch(/Participation records/);
    expect(result.visualizations).toContainEqual({ type: "alternativeRelationships" });
  });
  it.each(["legacy", "criterion-ties", "shared-points"])("suppresses unsupported %s ranking claims", (kind) => {
    const { execution, ranking } = fixture();
    if (kind === "legacy") delete execution.rawOutput.bordaRanking;
    else execution.rawOutput.bordaRanking.status = kind;
    const result = bordaGeneralAnalysis(generic, { ...execution, ranking });
    expect(result.interpretation).not.toMatch(/finished first|closest/);
    expect(result.interpretation).toMatch(/Participation records/);
    expect(result.visualizations).toEqual([{ type: "expertCollective" }]);
  });
});

import InterpretationPanel from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/InterpretationPanel.jsx";

it("keeps historical Borda interpretation cautious when model evidence is absent", () => {
  render(<InterpretationPanel executions={[{
    key: "base", modelApiKey: "borda", sourcePhase: 0,
    genericAnalysis: { interpretation: "" }, stageAnalyses: {},
  }]} />);
  expect(screen.queryByRole("heading", { name: "General analysis" })).not.toBeInTheDocument();
  expect(screen.getByText(/does not verify criterion positions/i)).toBeInTheDocument();
});

import { createTheme, ThemeProvider } from "@mui/material/styles";
import AnalyticalGraph from "../../../../../src/components/analyticalGraphs/AnalyticalGraph.jsx";

it("uses readable theme text for Borda chart headings and labels in light mode", () => {
  const theme = createTheme({ palette: { mode: "light", text: { primary: "#1d1d1b" } } });
  const visualization = { key: "borda-criterion-points", type: "heatmap", title: "Criterion position points",
    scale: { min: 1, max: 2, valuePrecision: 1 },
    data: { rows: [{ key: "a", label: "Alternative A" }, { key: "b", label: "Alternative B" }],
      columns: [{ key: "c", label: "Cost" }], values: [[1], [2]] } };
  render(<ThemeProvider theme={theme}><AnalyticalGraph visualization={visualization} dataView="analysis" /></ThemeProvider>);
  for (const element of [screen.getByRole("heading", { name: "Criterion position points" }),
    screen.getByRole("columnheader", { name: "Cost" }), screen.getByRole("rowheader", { name: "Alternative A" })]) {
    expect(getComputedStyle(element).color).toBe("rgb(29, 29, 27)");
  }
});
