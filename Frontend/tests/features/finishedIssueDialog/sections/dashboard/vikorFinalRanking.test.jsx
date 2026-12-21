import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import DashboardView from "../../../../../src/features/finishedIssueDialog/sections/dashboard/components/DashboardView.jsx";
import { buildDashboardData } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/buildFinishedIssueDashboardData.js";
import { selectVikorFinalRanking } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/selectVikorFinalRanking.js";

const ids = ["a", "b", "c", "d", "e"];
function fixture(ranks, scores) {
  const alternativeIds = ids.slice(0, ranks.length);
  const max = Math.max(...ranks);
  const status = max === 1 ? "no-discrimination" : ranks.filter((r) => r === 1).length > 1 ? "shared-lead" : "ranked";
  const vikorRanking = { version: 1, status, ranks, alternativeIds,
    leaderIds: max === 1 ? [] : alternativeIds.filter((_, i) => ranks[i] === 1),
    lastIds: max === 1 ? [] : alternativeIds.filter((_, i) => ranks[i] === max) };
  const ranking = alternativeIds.map((id, i) => ({ id, name: id, position: ranks[i], score: scores[i], formattedScore: String(scores[i]) }))
    .sort((a, b) => a.position - b.position);
  const execution = { key: "base", sourcePhase: 0, model: { name: "VIKOR", technical: { apiModelKey: "vikor" } },
    rawOutput: { vikorRanking }, standardizedOutput: { rankedAlternatives: ranking.map((r) => ({
      alternativeId: r.id, name: r.name, rank: r.position, score: r.score,
    })) } };
  return { execution, ranking, payload: { alternatives: alternativeIds.map((id) => ({ id, name: id })) } };
}

describe("new VIKOR Final Result groups", () => {
  it.each([
    [[1, 1], [.5, .5], ["blue", "blue"]],
    [[1, 1, 3], [1, 1, 0], ["green", "green", "red"]],
    [[1, 2, 2], [1, 0, 0], ["green", "red", "red"]],
    [[1, 1, 3, 4, 4], [1, 1, .5, 0, 0], ["green", "green", "blue", "red", "red"]],
    [[1, 2, 3], [1, .9999999999999, 0], ["green", "blue", "red"]],
  ])("colors groups from the stored ranks without display rounding", (ranks, scores, tones) => {
    const { execution, payload } = fixture(ranks, scores);
    const data = buildDashboardData({ payload, selectedExecution: execution });
    const { container } = render(<DashboardView data={data} />);
    const table = screen.getByRole("table", { name: "Final ranking" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.getAttribute("data-ranking-tone"))).toEqual(tones);
    expect(container.textContent).not.toMatch(/share the leading Q|no unique leader|same Q/);
    expect(rows[0]).toHaveAccessibleName(/rank 1/);
  });
  it("does not apply the policy to other models or old executions", () => {
    const { execution, ranking } = fixture([1, 1, 3], [1, 1, 0]);
    expect(selectVikorFinalRanking({ ...execution, model: { technical: { apiModelKey: "topsis" } } }, ranking)).toBeNull();
    expect(selectVikorFinalRanking({ ...execution, rawOutput: {} }, ranking)).toBeNull();
  });
  it("withholds the final ranking when a new marker is incomplete", () => {
    const { execution, payload } = fixture([1, 1, 3], [1, 1, 0]);
    execution.rawOutput.vikorRanking.leaderIds = ["a"];
    const data = buildDashboardData({ payload, selectedExecution: execution });
    render(<DashboardView data={data} />);
    expect(screen.getByText("The VIKOR ranking evidence is incomplete.")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Final ranking" })).not.toBeInTheDocument();
    const unsorted = fixture([1, 2, 3], [1, .5, 0]);
    unsorted.ranking[1].score = 1.1;
    expect(selectVikorFinalRanking(unsorted.execution, unsorted.ranking)).toEqual({ status: "invalid" });
  });
  it("renders the three findings from the synthetic demo evidence", () => {
    const { execution, payload } = fixture([1, 2, 3], [1, .5, 0]);
    const findings = [
      { kind: "balance", title: "Group utility and individual regret", text: "North design has the lowest S, while Central design has the lowest R." },
      { kind: "compromise", title: "Compromise conditions", text: "The verified compromise set contains North design, Central design. The advantage condition fails and the stability condition passes." },
      { kind: "strategy", title: "Strategy coefficient", text: "At v = 0.5, Q weights normalized S at 50.0% and normalized R at 50.0%." },
    ];
    payload.resultsAnalysis = { executions: [{ executionKey: "base", stageAnalyses: {
      alternativeEvaluation: { apiModelKey: "vikor", analysis: { facts: { sourcePhase: 0, keyFindings: findings } } },
    } }] };
    render(<DashboardView data={buildDashboardData({ payload, selectedExecution: execution })} />);
    const section = screen.getByRole("region", { name: "Key findings" });
    for (const finding of findings) expect(within(section).getByText(finding.text)).toBeInTheDocument();
  });
});
