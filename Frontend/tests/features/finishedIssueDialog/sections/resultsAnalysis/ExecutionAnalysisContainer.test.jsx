import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../../src/components/analyticalGraphs", () => ({
  AnalyticalGraph: ({ visualization }) => <div data-testid="catalog-chart">{visualization.title}</div>,
}));

import ResultsAnalysisView from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/ResultsAnalysisView.jsx";
import { fitsExecutionColumns } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/executionAnalysisLayout.js";
import { withComparableVisualizationScales } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/withComparableVisualizationScales.js";
import { compareRelationshipDetailScale } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/compareRelationshipDetailScale.js";

const chart = (key, title) => ({ key, title, type: "bar", data: { categories: ["A"], series: [{ values: [0.7] }] } });
const stage = (...visualizations) => ({ analysis: { interpretation: visualizations.map((v) => v.title).join("\n\n"),
  sections: [{ id: "section", title: "Model section", order: 0, visualizations }] } });
const evidence = { base: { alternativeIds: ["a", "b"], criterionIds: ["x"], directions: ["max"], matrix: [[1], [2]] } };
const execution = (key, modelName, criteria, alternatives, score) => ({
  key, displayLabel: key, fullLabel: key + " · " + modelName, modelName, modelApiKey: modelName.toLowerCase(), color: "#27d5e4", available: true,
  ranking: [{ id: key, name: "Winner " + key, position: 1, score, formattedScore: String(score) }],
  genericAnalysis: { interpretation: "General " + key },
  stageAnalyses: { ...(criteria && { criteriaWeighting: stage(...criteria) }), alternativeEvaluation: stage(...alternatives) },
  rawOutput: { numericEvidence: evidence },
});
const fixtures = () => [
  execution("Base", "TOPSIS", [chart("weights", "TOPSIS weights")], [chart("topsis-numeric-ideal-distances", "Ideal distances"), chart("distances", "Distances")], 0.8),
  execution("Scenario with a very long name", "VIKOR", null, [chart("vikor", "Compromise")], -12),
  execution("Third", "Borda", [chart("borda-weights", "Borda weights")], [chart("borda", "Votes")], 450),
];
const renderView = (selected, activeView = "visualizations") => render(<ResultsAnalysisView
  data={{ selected, selection: { label: "Viewing executions", canAddMore: true }, selectableOptions: [],
    executionVisualizations: Object.fromEntries(selected.map((e) => [e.key, { mode: "single", canonicalProjections: [], consensus: {} }])) }}
  selection={{ selectedExecutionKeys: selected.map((e) => e.key), removeExecution: vi.fn(), toggleExecution: vi.fn() }}
  navigation={{ activeView, setActiveView: vi.fn() }} />);

afterEach(() => vi.restoreAllMocks());

describe("execution analysis container", () => {
  it("uses the available width for one, two or three columns", () => {
    expect(fitsExecutionColumns(390, 1)).toBe(true);
    expect(fitsExecutionColumns(1352, 2)).toBe(false);
    expect(fitsExecutionColumns(1353, 2)).toBe(true);
    expect(fitsExecutionColumns(1000, 3)).toBe(false);
    expect(fitsExecutionColumns(2046, 3)).toBe(true);
  });

  describe.each(["visualizations", "interpretation"])("%s execution headings", (view) => {
    it.each([
      ["base alone", [0]],
      ["scenario alone", [1]],
      ["two executions", [0, 1]],
      ["three executions", [0, 1, 2]],
    ])("keeps context without redundant headings for %s", (_, indexes) => {
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 2200 });
      const entries = fixtures();
      const selected = indexes.map((index) => entries[index]);
      renderView(selected, view);
      expect(screen.getByRole("button", { name: "Executions" })).toBeVisible();
      const panels = screen.getAllByTestId("execution-analysis-panel");
      expect(panels).toHaveLength(selected.length);
      panels.forEach((panel, index) => {
        const { displayLabel, ranking } = selected[index];
        const section = within(panel);
        const heading = section.queryByRole("heading", { name: displayLabel, exact: true });
        if (selected.length > 1) expect(heading).toBeVisible();
        else expect(heading).not.toBeInTheDocument();
        if (view === "visualizations" && selected.length > 1) {
          expect(section.getByRole("heading", { name: "Final ranking" })).toBeVisible();
          expect(section.getByText(ranking[0].name)).toBeVisible();
          expect(section.getByText(ranking[0].formattedScore)).toBeVisible();
          expect(section.getByText(String(ranking[0].position))).toBeVisible();
        } else if (view === "visualizations") {
          expect(section.queryByRole("heading", { name: "Final ranking" })).not.toBeInTheDocument();
          expect(section.queryByText(ranking[0].name)).not.toBeInTheDocument();
        } else {
          expect(section.getByText("General " + displayLabel)).toBeVisible();
        }
      });
    });
  });

  it("renders independent catalogs, semantic order and original rankings through Results Analysis", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 2200, left: 0, top: 0, right: 2200, bottom: 0, height: 0 });
    renderView(fixtures());
    expect(screen.getByTestId("execution-analysis-viewport")).toHaveAttribute("data-layout", "columns");
    const panels = screen.getAllByTestId("execution-analysis-panel");
    expect(panels).toHaveLength(3);
    const charts = panels.map((panel) => within(panel).getAllByTestId("catalog-chart").map((node) => node.textContent));
    expect(charts).toEqual([["TOPSIS weights", "Ideal distances", "Distances"], ["Compromise"], ["Borda weights", "Votes"]]);
    expect(within(panels[1]).queryByText("Criteria weighting visualizations")).toBeNull();
    expect(within(panels[0]).getByText("General visualizations").compareDocumentPosition(within(panels[0]).getByText("Criteria weighting visualizations")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(panels[0]).getByText("Criteria weighting visualizations").compareDocumentPosition(within(panels[0]).getByText("Alternative evaluation visualizations")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(panels[1]).getByText("Winner Scenario with a very long name")).toBeInTheDocument();
    expect(within(panels[1]).getByText("-12")).toBeInTheDocument();
    expect(within(panels[2]).getByText("450")).toBeInTheDocument();
  });

  it("supports keyboard selection and native scroll in both views without moving focus", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 390 });
    renderView(fixtures(), "interpretation");
    const viewport = screen.getByTestId("execution-analysis-viewport");
    expect(viewport).toHaveAttribute("data-layout", "carousel");
    const next = screen.getByRole("tab", { name: /Scenario with a very long name/ });
    next.focus();
    fireEvent.keyDown(next, { key: "Enter" });
    fireEvent.click(next);
    expect(next).toHaveFocus();
    expect(next).toHaveAttribute("aria-selected", "true");
    expect(viewport.scrollLeft).toBe(390);
    expect(screen.getAllByTestId("execution-analysis-panel")[0]).toHaveAttribute("inert");
    viewport.scrollLeft = 780;
    fireEvent.scroll(viewport);
    expect(screen.getByRole("tab", { name: "Third" })).toHaveAttribute("aria-selected", "true");
    expect(within(screen.getAllByTestId("execution-analysis-panel")[2]).getByText("General Third")).toBeInTheDocument();
  });

  it("shares only guarded scales without altering catalogs or original values", () => {
    const a = chart("topsis-numeric-closeness", "A");
    const b = chart("topsis-numeric-closeness", "B");
    const one = execution("A", "TOPSIS", null, [a], 0.3);
    const two = execution("B", "TOPSIS", null, [b], 0.9);
    const get = (e) => e.stageAnalyses.alternativeEvaluation.analysis.sections[0].visualizations[0];
    const comparable = withComparableVisualizationScales([one, two]);
    expect(comparable.map((e) => get(e).valueAxis)).toEqual([{ min: 0, max: 1 }, { min: 0, max: 1 }]);
    expect(get(one).valueAxis).toBeUndefined();
    const incompatible = { ...two, rawOutput: { numericEvidence: { base: { ...evidence.base, matrix: [[5], [6]] } } } };
    expect(withComparableVisualizationScales([one, incompatible]).map((e) => get(e).valueAxis)).toEqual([undefined, undefined]);
    expect(comparable.map((e) => e.ranking[0].score)).toEqual([0.3, 0.9]);
  });

  it("shares relationship detail ranges only for the same TOPSIS numeric space and phases", () => {
    const relationships = (key, scores) => {
      const alternatives = scores.map((score, i) => ({ alternativeId: `id-${i}`, name: `Alternative ${i}`, rank: i + 1, score }));
      const phase = { phase: 0, alternatives, pairs: [{ leftAlternativeId: "id-0", rightAlternativeId: "id-1", relativeSeparation: 1 }] };
      return { key, modelApiKey: "topsis", rawOutput: { numericEvidence: { base: { ...evidence.base, alternativeIds: ["id-0", "id-1"] } } },
        phaseResults: [{ phase: 0, standardizedOutput: { rankedAlternatives: alternatives } }],
        genericAnalysis: { visualizations: [{ type: "alternativeRelationships", phases: [phase] }] } };
    };
    const a = relationships("a", [0.8, 0.2]);
    const b = relationships("b", [0.6, 0.4]);
    expect(compareRelationshipDetailScale([a, b])).toBeCloseTo(0.6);
    expect(compareRelationshipDetailScale([a, { ...b, modelApiKey: "vikor" }])).toBeNull();
    expect(compareRelationshipDetailScale([a, { ...b, rawOutput: { numericEvidence: { base: { ...b.rawOutput.numericEvidence.base, matrix: [[2], [3]] } } } }])).toBeNull();
    expect(compareRelationshipDetailScale([a, { ...b, phaseResults: [] }])).toBeNull();
  });
});
