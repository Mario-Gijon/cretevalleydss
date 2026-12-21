import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import BordaCriterionPoints from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/BordaCriterionPoints.jsx";
import { selectRankingDecoration } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/selectRankingDecoration.js";
import FinalResultRanking from "../../../../../src/features/finishedIssueDialog/sections/dashboard/components/FinalResultRanking.jsx";

function fixture() {
  const ids = ["A", "B", "C"], scores = [5, 5, 2], ranks = [1, 1, 3], order = [0, 1, 2];
  const evidence = { version: 2, status: "shared-points", alternativeIds: ids,
    criterionIds: ["c", "d"], retainedCriterionIds: ["c", "d"], directions: ["max", "max"],
    points: [[3, 2], [2, 3], [1, 1]], pointsDoubled: [[6, 4], [4, 6], [2, 2]], scores, ranks, order };
  const ranking = ids.map((id, i) => ({ id, name: id, score: scores[i], position: ranks[i] }));
  const execution = { model: { technical: { apiModelKey: "borda" } }, rawOutput: {
    bordaRanking: evidence, collective_matrix: [[3, 2], [2, 3], [1, 1]], matrix_used: [[3, 2], [2, 3], [1, 1]],
    collective_scores: scores, collective_ranking: order } };
  return { ranking, execution };
}

describe("corrected Borda presentation", () => {
  it("uses verified competition ranks, including shared leaders", () => {
    const { ranking, execution } = fixture();
    const decoration = selectRankingDecoration({}, execution, ranking);
    expect(decoration).toEqual({ allTied: false, leaderIds: ["A", "B"], lastIds: ["C"] });
    render(<FinalResultRanking ranking={ranking} decoration={decoration} />);
    expect(within(screen.getByRole("table", { name: "Final ranking" })).getAllByRole("row").slice(1)
      .map((r) => r.getAttribute("data-ranking-tone"))).toEqual(["green", "green", "red"]);
    execution.rawOutput.bordaRanking.pointsDoubled[0][0]--;
    expect(selectRankingDecoration({}, execution, ranking)).toEqual({ neutral: true, leaderIds: [], lastIds: [] });
  });
  it("renders a themed heatmap, fractions and accessible stacked contributions", async () => {
    const descriptor = { title: "Criterion position points", totalMax: 6, data: {
      rows: [{ key: "A", label: "A", rank: 1, total: 5.5 }, { key: "B", label: "B", rank: 2, total: 4.5 },
        { key: "C", label: "C", rank: 3, total: 2 }],
      columns: [{ key: "c", label: "Quality" }, { key: "d", label: "Cost" }],
      values: [[2.5, 3], [2.5, 2], [1, 1]] } };
    for (const mode of ["light", "dark"]) {
      const view = render(<ThemeProvider theme={createTheme({ palette: { mode } })}><BordaCriterionPoints descriptor={descriptor} /></ThemeProvider>);
      expect(screen.getByRole("region", { name: /criterion points matrix/i })).toBeInTheDocument();
      const cell = screen.getByLabelText("A, Quality: 2.5 points");
      expect(cell).toHaveAttribute("tabindex", "0");
      expect(cell).toHaveStyle({ display: "block" });
      cell.focus();
      fireEvent.mouseOver(cell);
      expect(await screen.findByRole("tooltip")).toHaveTextContent("A, Quality: 2.5 points");
      fireEvent.click(screen.getByRole("button", { name: "Stacked bars" }));
      expect(screen.getByLabelText("Criterion legend")).toBeInTheDocument();
      expect(screen.getByRole("img", { name: "B, Cost: 2 points" })).toBeInTheDocument();
      expect(screen.getByText("1 · A · 5.5 points")).toBeInTheDocument();
      view.unmount();
    }
  });
  it("does not turn a complete tie into a leading group", () => {
    const { ranking, execution } = fixture(), raw = execution.rawOutput, e = raw.bordaRanking;
    raw.collective_matrix = raw.matrix_used = [[3, 1], [2, 2], [1, 3]];
    e.points = [[3, 1], [2, 2], [1, 3]]; e.pointsDoubled = [[6, 2], [4, 4], [2, 6]];
    e.scores = raw.collective_scores = [4, 4, 4]; e.ranks = [1, 1, 1]; e.status = "no-discrimination";
    ranking.forEach((r) => { r.score = 4; r.position = 1; });
    expect(selectRankingDecoration({}, execution, ranking)).toEqual({ allTied: true, leaderIds: [], lastIds: [] });
  });
});
