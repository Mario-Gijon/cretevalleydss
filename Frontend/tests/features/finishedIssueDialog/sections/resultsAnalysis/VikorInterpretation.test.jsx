import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { getVisualizationReadingGuide } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/visualizationReadingGuides.js";
import { readOnlyVikorSummary } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/vikorPreviewSummary.js";
import VikorInterpretation from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/VikorInterpretation.jsx";

const facts = { available: true, sourcePhase: 2, v: .5,
  items: [{ id: "a", name: "North design", s: .35, r: .35, q: .5 },
    { id: "b", name: "Central design", s: .46, r: .195, q: 11 / 60 },
    { id: "c", name: "South design", s: .65, r: .325, q: 57 / 62 }],
  compromise: { status: "verified", c1: false, c2: true, alternativeIds: ["b", "a"] } };
const execution = { sourcePhase: 2, modelApiKey: "vikor",
  stageAnalyses: { alternativeEvaluation: { apiModelKey: "vikor", analysis: { facts } } },
  rawOutput: { vikorRanking: { version: 1, status: "ranked", alternativeIds: ["a", "b", "c"],
    ranks: [2, 1, 3], leaderIds: ["b"], lastIds: ["c"] } } };

describe("VIKOR interpretation", () => {
  it("explains the tradeoff, retained options and a verified change without repeating the ranking", () => {
    render(<VikorInterpretation execution={execution} facts={facts} />);
    expect(screen.getByText(/North design has less to make up.*Central design is better protected/)).toBeInTheDocument();
    expect(screen.getByText(/gap between the first two options.*required margin.*Central design and North design/)).toBeInTheDocument();
    expect(screen.getByText(/all the emphasis went to the overall shortfall, North design would lead instead/)).toBeInTheDocument();
    expect(screen.queryByText(/Lower Q ranks ahead|Central design ranks first/)).not.toBeInTheDocument();
  });
  it("explains how to read each VIKOR chart and the limits of lower Q", () => {
    const shortfalls = getVisualizationReadingGuide({ key: "vikor-s-r" }).text;
    const index = getVisualizationReadingGuide({ key: "vikor-q" }).text;
    expect(shortfalls).toMatch(/each pair of bars.*shorter bars.*compare/i);
    expect(index).toMatch(/shorter bar ranks ahead.*does not make one option best/i);
  });
  it("preserves official read-only ties and withholds uncertain estimates", () => {
    const contract = { v: .5, ds: 1, dr: 1, lines: [
      { id: "a", name: "A", s: 0, r: 1, q: .5 }, { id: "b", name: "B", s: 1, r: 0, q: .5 },
    ] };
    const tied = { rawOutput: { vikorRanking: { version: 1, status: "no-discrimination",
      alternativeIds: ["a", "b"], ranks: [1, 1], leaderIds: [], lastIds: [] } } };
    expect(readOnlyVikorSummary(contract, tied, .5)).toMatchObject({ official: true,
      ranking: [{ position: 1 }, { position: 1 }] });
    expect(readOnlyVikorSummary(contract, tied, .5 + 1e-12)).toBeNull();
    expect(readOnlyVikorSummary(contract, tied, .75)).toMatchObject({ official: false,
      ranking: [{ id: "a", position: 1 }, { id: "b", position: 2 }] });
    expect(readOnlyVikorSummary(contract, { rawOutput: {} }, .5)).toBeNull();
  });
  it("renders untrusted names as text and withholds mismatched evidence", () => {
    const hostile = { ...facts, items: facts.items.map((r, i) => i ? r : { ...r, name: "<img src=x onerror=alert(1)>" }) };
    const { container, rerender } = render(<VikorInterpretation execution={execution} facts={hostile} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("<img src=x onerror=alert(1)>");
    rerender(<VikorInterpretation execution={{ ...execution, sourcePhase: 1 }} facts={hostile} />);
    expect(screen.getByText(/does not contain enough verified detail/)).toBeInTheDocument();
  });
});
