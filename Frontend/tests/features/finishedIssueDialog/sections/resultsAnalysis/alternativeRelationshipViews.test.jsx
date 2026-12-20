import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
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

  it("offers four views, a shared detail scale and accessible exact values", () => {
    render(<AlternativeRelationshipsVisualization executions={[fixture(), fixture("scenario", [[0.6, 0.6, 0.3, 0.2, 0.1]])]} />);
    for (const name of ["Distance Matrix", "Relationship Network", "Distance Bars", "Bubble Matrix"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
    const matrices = screen.getAllByRole("table", { name: "Absolute and relative distances" });
    expect(within(matrices[0]).getAllByRole("row")).toHaveLength(6);
    expect(within(matrices[0]).getAllByLabelText(/Absolute distance Δ 0; relative distance 0/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Detail scale (shared)" }));
    expect(screen.getByText(/largest absolute gap across all available phases/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Bubble Matrix" }));
    expect(screen.getAllByRole("table", { name: /Bubble area represents absolute distance/ })).toHaveLength(2);
    expect(screen.getAllByText("0").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Distance Bars" }));
    expect(screen.getAllByText(/Bars start at 0/)).toHaveLength(2);
  });

  it("shares an ID anchor, explains ties and keeps pair selection accessible", () => {
    render(<AlternativeRelationshipsVisualization executions={[fixture(), fixture("scenario", [[0.6, 0.6, 0.3, 0.2, 0.1]])]} />);
    fireEvent.click(screen.getByRole("button", { name: "Relationship Network" }));
    expect(screen.getAllByText(/top score or rank is tied/)).toHaveLength(2);
    const anchors = screen.getAllByRole("combobox", { name: "Anchor" });
    expect(anchors[0].getAttribute("aria-labelledby")).not.toBe(anchors[1].getAttribute("aria-labelledby"));
    fireEvent.mouseDown(anchors[0]);
    fireEvent.click(screen.getByRole("option", { name: "Alternative 2" }));
    expect(anchors[0]).toHaveTextContent("Alternative 2");
    expect(anchors[1]).toHaveTextContent("Alternative 2");
    expect(screen.getAllByRole("combobox", { name: "Compare with" })).toHaveLength(2);
    expect(screen.getAllByRole("img", { name: "Circular relationship network" })).toHaveLength(2);
  });

  it("keeps generic fallback in mixed comparisons and does not invent distances", () => {
    render(<AlternativeRelationshipsVisualization executions={[fixture(), fixture("other", [[0.6, 0.2]], "topsis_2tuple")]} />);
    expect(screen.getByRole("table", { name: "Triangular alternative relationships matrix" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Relationship Network" }));
    expect(screen.getByRole("img", { name: "Circular relationship network" })).toBeInTheDocument();
    expect(screen.getByText(/Verified absolute TOPSIS distances are unavailable/)).toBeInTheDocument();
  });

  it("limits dense views, paginates large matrices and handles zero range", () => {
    const { rerender } = render(<AlternativeRelationshipsVisualization executions={[fixture("large", [scores(30)])]} />);
    expect(screen.queryByRole("button", { name: "Relationship Network" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Bubble Matrix" })).not.toBeInTheDocument();
    expect(screen.getByText(/Rows 1 of 3/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Next" })[0]);
    expect(screen.getByText(/Rows 2 of 3/)).toBeInTheDocument();
    rerender(<AlternativeRelationshipsVisualization executions={[fixture("equal", [[0.5, 0.5], [0.5, 0.5]])]} />);
    expect(screen.getByText(/All scores in this execution are equal/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Detail scale (shared)" })).toBeDisabled();
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Phase" }));
    fireEvent.click(screen.getByRole("option", { name: "Initial" }));
    expect(screen.getByRole("combobox", { name: "Phase" })).toHaveTextContent("Initial");
  });

  it.each([2, 3, 5, 10, 11, 20, 21, 30])("keeps views readable for %i alternatives", (count) => {
    const execution = fixture("long", [scores(count)]);
    phaseOf(execution).alternatives[0].name = "A very long alternative name ".repeat(8);
    render(<AlternativeRelationshipsVisualization executions={[execution]} />);
    expect(screen.getAllByText(/A very long alternative name/).length).toBeGreaterThan(0);
    expect(Boolean(screen.queryByRole("button", { name: "Relationship Network" }))).toBe(count <= 10);
    expect(Boolean(screen.queryByRole("button", { name: "Bubble Matrix" }))).toBe(count <= 20);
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
