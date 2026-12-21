import { createTheme, ThemeProvider } from "@mui/material/styles";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
vi.mock("react-chartjs-2", () => ({ Bar: ({ data }) => <div data-testid="distance-bars">{data.labels.join(", ")}</div> }));
import AlternativeRelationshipsVisualization from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/AlternativeRelationshipsVisualization.jsx";
import { buildRelationshipView, relationshipNeighbors } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/alternativeRelationshipViews.js";

function fixture(key = "base", scoresByPhase = [[0.8, 0.8, 0.4, 0.2, 0.1]], modelApiKey = "topsis") {
  const all = scoresByPhase.flat(), range = Math.max(...all) - Math.min(...all);
  const phases = scoresByPhase.map((scores, phase) => {
    const alternatives = scores.map((score, i) => ({ alternativeId: `id-${i}`, name: `Alternative ${i}`,
      rank: scores.filter((s) => s > score).length + 1, score }));
    const pairs = alternatives.flatMap((a, i) => alternatives.slice(i + 1).map((b) => ({
      leftAlternativeId: a.alternativeId, rightAlternativeId: b.alternativeId,
      relativeSeparation: range > 1e-12 ? Math.abs(a.score - b.score) / range : 0,
    })));
    return { phase, alternatives, pairs };
  });
  const phaseResults = phases.map((p) => ({ phase: p.phase, standardizedOutput: { rankedAlternatives: [...p.alternatives].reverse() } }));
  return { key, displayLabel: key, modelApiKey, phaseResults, genericAnalysis: { visualizations: [{ type: "alternativeRelationships", phases }] } };
}
const phaseOf = (e) => e.genericAnalysis.visualizations[0].phases[0];
const scores = (n) => Array.from({ length: n }, (_, i) => i / Math.max(1, n - 1));

describe("alternative relationships", () => {
  it("verifies phase, ID, absolute and execution-relative distances", () => {
    const e = fixture("base", [[0.8, 0.8, 0.4], [1, 0.5, 0]]);
    const { map } = buildRelationshipView(phaseOf(e), e);
    expect(map.pairs[0]).toMatchObject({ absolute: 0, relative: 0 });
    expect(map.pairs[1]).toMatchObject({ absolute: 0.4, relative: 0.4 });
    expect(relationshipNeighbors(map, "string:id-0")[0].other).toBe("string:id-1");
    e.phaseResults[0].standardizedOutput.rankedAlternatives[0].score = NaN;
    expect(buildRelationshipView(phaseOf(e), e).map).toBeNull();
  });

  it("offers only matrix and bars with detail first and shared scale", () => {
    render(<AlternativeRelationshipsVisualization executions={[fixture(), fixture("scenario"), fixture("third")]} />);
    const group = screen.getByLabelText("Alternative relationship representation");
    expect(within(group).getAllByRole("button")).toHaveLength(2);
    const scale = screen.getByLabelText("Distance scale");
    const buttons = within(scale).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["Detail Scale", "Full Scale"]);
    expect(buttons[0]).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(buttons[1]);
    expect(buttons[1]).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("table", { name: "Alternative relationships distance matrix" })).toHaveLength(3);
    fireEvent.click(within(group).getByRole("button", { name: "Distance Bars" }));
    expect(screen.getAllByRole("combobox", { name: "Alternative" })).toHaveLength(3);
    expect(screen.getByText("Explore how close or distant the results of the alternatives are. Shorter bars indicate results closer to the selected alternative.")).toBeInTheDocument();
    expect(screen.getAllByTestId("distance-bars")).toHaveLength(3);
  });

  it("shares the selected alternative and explains ties", () => {
    render(<AlternativeRelationshipsVisualization executions={[fixture(), fixture("scenario")]} />);
    fireEvent.click(screen.getByRole("button", { name: "Distance Bars" }));
    expect(screen.getAllByText(/top score or rank is tied/)).toHaveLength(2);
    const anchors = screen.getAllByRole("combobox", { name: "Alternative" });
    fireEvent.mouseDown(anchors[0]);
    fireEvent.click(screen.getByRole("option", { name: "Alternative 2" }));
    expect(anchors[0]).toHaveTextContent("Alternative 2");
    expect(anchors[1]).toHaveTextContent("Alternative 2");
  });

  it("keeps generic fallback in mixed comparisons", () => {
    render(<AlternativeRelationshipsVisualization executions={[fixture(), fixture("other", [[0.6, 0.2]], "topsis_2tuple")]} />);
    expect(screen.getAllByRole("table", { name: "Alternative relationships distance matrix" })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Distance Bars" }));
    expect(screen.getByRole("combobox", { name: "Alternative" })).toBeInTheDocument();
  });

  it.each([2, 3, 5, 10, 20, 30])("keeps long names and paginates %i alternatives", (count) => {
    const execution = fixture("long", [scores(count)]);
    phaseOf(execution).alternatives[0].name = "A very long alternative name ".repeat(8);
    render(<AlternativeRelationshipsVisualization executions={[execution]} />);
    expect(screen.getAllByText(/A very long alternative name/).length).toBeGreaterThan(0);
    if (count > 10) expect(screen.getByText(/Rows 1 of/)).toBeInTheDocument();
  });

  it("handles equal scores without zooming", () => {
    render(<AlternativeRelationshipsVisualization executions={[fixture("equal", [[0.5, 0.5], [0.5, 0.5]])]} />);
    expect(screen.getByText(/All scores in this result are equal/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Detail Scale" })).toBeDisabled();
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Phase" }));
    fireEvent.click(screen.getByRole("option", { name: "Initial" }));
    expect(screen.getByRole("combobox", { name: "Phase" })).toHaveTextContent("Initial");
  });

  it.each(["light", "dark"])("keeps cell colors and readable ink in %s mode", (mode) => {
    render(<ThemeProvider theme={createTheme({ palette: { mode } })}>
      <AlternativeRelationshipsVisualization executions={[fixture()]} />
    </ThemeProvider>);
    const cell = screen.getByLabelText(/Alternative 1, Alternative 0. Score distance: 0/);
    expect(cell).toHaveStyle({ color: "#000" });
    expect(cell).toHaveAttribute("tabindex", "0");
    expect(screen.getByText("Explore how close or distant the results of the alternatives are. Lighter cells indicate closer results.")).toBeInTheDocument();
  });

  it.each(["topsis", "vikor", "borda", "edas", "aras", "waspas", "marcos", "promethee_vi"])(
    "renders the same complete symmetric matrix through the shared table for %s", (model) => {
      const problem = fixture("same", [[0.941234567, 0.33, 0.2]], model);
      render(<AlternativeRelationshipsVisualization executions={[problem]} />);
      const table = screen.getByRole("table", { name: "Alternative relationships distance matrix" });
      const cells = within(table).getAllByLabelText(/distance:/i);
      expect(cells).toHaveLength(9);
      expect(cells[1]).toHaveTextContent(model === "topsis" ? "0.611" : "0.825");
      expect(cells[1].textContent).toBe(cells[3].textContent);
      expect(cells[1]).toHaveAccessibleName(model === "topsis"
        ? "Alternative 0, Alternative 1. Score distance: 0.611"
        : "Alternative 0, Alternative 1. Relative distance: 0.825");
      expect([cells[0], cells[4], cells[8]].map((cell) => cell.textContent)).toEqual(["0", "0", "0"]);
    },
  );

  it("paginates both axes independently without hiding the reciprocal half", () => {
    render(<AlternativeRelationshipsVisualization executions={[fixture("large", [scores(13)])]} />);
    fireEvent.click(screen.getByRole("button", { name: "Next columns" }));
    expect(screen.getByText("Rows 1 of 2")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Alternative 12" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Alternative 0, Alternative 12. Score distance: 1/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next rows" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous columns" }));
    expect(screen.getByLabelText(/Alternative 12, Alternative 0. Score distance: 1/)).toBeInTheDocument();
  });

  it("falls back when a relative pair is missing or inconsistent", () => {
    const e = fixture();
    phaseOf(e).pairs.pop();
    const view = buildRelationshipView(phaseOf(e), e);
    expect(view.matrix.hasMissingPairs).toBe(true);
    expect(view.map).toBeNull();
    render(<AlternativeRelationshipsVisualization executions={[e]} />);
    expect(screen.getByText(/Unavailable pairs are shown with a dash/)).toBeInTheDocument();
  });
});
