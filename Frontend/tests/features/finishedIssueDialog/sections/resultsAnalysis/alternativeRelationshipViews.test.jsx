import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import AlternativeRelationshipsVisualization from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/AlternativeRelationshipsVisualization.jsx";
import { buildRelationshipView, relationshipNeighbors } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/alternativeRelationshipViews.js";
import { buildAlternativeStyles } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/alternativeIdColor.js";

function fixture(key = "base", scorePhases = [[0.8, 0.8, 0.4, 0.2, 0.1]]) {
  const all = scorePhases.flat();
  const range = Math.max(...all) - Math.min(...all);
  const phases = scorePhases.map((scores, phase) => {
    const alternatives = scores.map((score, i) => ({ alternativeId: String.fromCharCode(97 + i), name: String.fromCharCode(65 + i),
      rank: scores.filter((other) => other > score).length + 1 }));
    const pairs = alternatives.flatMap((left, i) => alternatives.slice(i + 1).map((right, j) => ({
      leftAlternativeId: left.alternativeId, rightAlternativeId: right.alternativeId,
      relativeSeparation: range > 1e-12 ? Math.abs(scores[i] - scores[i + j + 1]) / range : 0,
    })));
    return { phase, alternatives, pairs };
  });
  const phaseResults = scorePhases.map((scores, phase) => ({ phase, standardizedOutput: { rankedAlternatives:
    phases[phase].alternatives.map((a, i) => ({ ...a, score: scores[i] })).reverse() } }));
  return { key, displayLabel: key, modelApiKey: "topsis", phaseResults,
    genericAnalysis: { visualizations: [{ type: "alternativeRelationships", phases }] } };
}
const phaseOf = (execution) => execution.genericAnalysis.visualizations[0].phases[0];

describe("alternative relationships", () => {
  it("uses the same phase and IDs for absolute and execution-relative distances", () => {
    const execution = fixture("base", [[0.8, 0.8, 0.4], [1, 0.5, 0]]);
    const { map } = buildRelationshipView(phaseOf(execution), execution);
    expect(map.alternatives.map((a) => a.score)).toEqual([0.8, 0.8, 0.4]);
    expect(map.pairs).toHaveLength(3);
    expect(map.pairs[0]).toMatchObject({ absolute: 0, relative: 0 });
    expect(map.pairs[1].absolute).toBeCloseTo(0.4);
    expect(map.pairs[1].relative).toBeCloseTo(0.4);
    expect(relationshipNeighbors(map, "string:a")[0].other).toBe("string:b");
  });

  it("keeps the matrix when scores, identity, model or relative data cannot be verified", () => {
    const execution = fixture();
    const phase = phaseOf(execution);
    for (const broken of [
      { ...execution, modelApiKey: "topsis_2tuple" },
      { ...execution, phaseResults: [] },
      { ...execution, phaseResults: [{ ...execution.phaseResults[0], standardizedOutput: { rankedAlternatives: [] } }] },
      { ...execution, phaseResults: [{ ...execution.phaseResults[0], rawOutput: { numericEvidence: { version: 1, base: { alternativeIds: ["a"] }, scores: [0] } } }] },
    ]) {
      const view = buildRelationshipView(phase, broken);
      expect(view.matrix).toBeTruthy();
      expect(view.map).toBeNull();
    }
    phase.pairs[0].relativeSeparation = 0.3;
    expect(buildRelationshipView(phase, execution).map).toBeNull();
  });

  it("renders each pair once with native headers and preserves zero and missing values", () => {
    const execution = fixture();
    phaseOf(execution).pairs.pop();
    render(<AlternativeRelationshipsVisualization executions={[execution]} />);
    const table = screen.getByRole("table", { name: "Triangular alternative relationships matrix" });
    expect(within(table).getAllByRole("columnheader")).toHaveLength(5);
    expect(table.querySelectorAll("td span[tabindex]")).toHaveLength(10);
    expect(within(table).getByText("0")).toBeInTheDocument();
    expect(within(table).getByText("—")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Proximity Map" }));
    expect(screen.getByRole("status")).toHaveTextContent("unavailable");
  });

  it("keeps tied centers together, uses fixed x and y, and synchronizes only the anchor", () => {
    const first = fixture("Base");
    const second = fixture("Scenario", [[0.6, 0.6, 0.3, 0.2, 0.1]]);
    render(<AlternativeRelationshipsVisualization executions={[first, second]} />);
    fireEvent.click(screen.getByRole("button", { name: "Proximity Map" }));
    const maps = screen.getAllByRole("group", { name: "TOPSIS score proximity map" });
    expect(maps).toHaveLength(2);
    const circles = [...maps[0].querySelectorAll("circle")];
    expect(circles).toHaveLength(4);
    expect(circles.every((circle) => circle.getAttribute("cy") === "170")).toBe(true);
    expect(circles[0]).toHaveAttribute("cx", String(38 + 0.1 * 684));
    expect(within(maps[0]).getByRole("button", { name: /A, B · C 0.8/ })).toBeInTheDocument();
    expect(screen.getAllByText(/Δ/).length).toBe(6);
    const anchors = screen.getAllByRole("combobox", { name: "Selected alternative" });
    fireEvent.mouseDown(anchors[0]);
    fireEvent.click(screen.getByRole("option", { name: /C · 0.4/ }));
    expect(anchors[0]).toHaveTextContent("C");
    expect(anchors[1]).toHaveTextContent("C");
    const comparisons = screen.getAllByRole("combobox", { name: "Compare with" });
    fireEvent.mouseDown(comparisons[0]);
    fireEvent.click(screen.getByRole("option", { name: "E" }));
    expect(comparisons[0]).toHaveTextContent("E");
    expect(comparisons[1]).not.toHaveTextContent("E");
    const styles = buildAlternativeStyles(["e", "c", "a", "d", "b", "f", "g"]);
    expect(new Set(["a", "b", "c", "d", "e", "f"].map((id) => styles.get(id).color)).size).toBe(6);
    expect(styles.get("g").marker).toBe("rect");
    expect(buildAlternativeStyles(["a", "b", "c", "d", "e", "f", "g"]).get("c")).toEqual(styles.get("c"));
    fireEvent.click(screen.getByRole("button", { name: "Triangular Matrix" }));
    expect(screen.getAllByRole("table", { name: "Triangular alternative relationships matrix" })).toHaveLength(2);
  });

  it("preserves equal scores and phase history without inventing separation", () => {
    const execution = fixture("base", [[0.5, 0.5], [0.5, 0.5]]);
    render(<AlternativeRelationshipsVisualization executions={[execution]} />);
    expect(screen.getByText(/All relative separations are zero/)).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Phase" }));
    fireEvent.click(screen.getByRole("option", { name: "Initial" }));
    fireEvent.click(screen.getByRole("button", { name: "Proximity Map" }));
    expect(screen.getByRole("button", { name: /A, B · C 0.5/ })).toBeInTheDocument();
    expect(screen.getByText(/Absolute score distance 0 · Relative separation 0/)).toBeInTheDocument();
  });
});
