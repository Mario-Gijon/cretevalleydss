import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import AnalyticalGraph from "../../../../../src/components/analyticalGraphs/AnalyticalGraph.jsx";
import { buildModelAnalysisSections } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/modelAnalysisSections.js";
import { selectDeclaredKeyFindings } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/selectDeclaredKeyFindings.js";
import VisualizationsPanel from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/VisualizationsPanel.jsx";
import InterpretationPanel from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/InterpretationPanel.jsx";
import { withComparableVisualizationScales } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/withComparableVisualizationScales.js";

describe("declared analysis plugins", () => {
  it("keeps the common descriptor dispatcher independent of model identity", () => {
    const source = readFileSync(resolve(process.cwd(), "src/features/finishedIssueDialog/sections/resultsAnalysis/logic/modelAnalysisSections.js"), "utf8");
    expect(source).not.toMatch(/apiModelKey|modelApiKey|waspas|vikor|topsis/i);
    const registry = readFileSync(resolve(process.cwd(), "src/components/analyticalGraphs/analyticalGraphRegistry.js"), "utf8");
    expect(registry).not.toMatch(/waspas|vikor|topsis/i);
    for (const panel of ["VisualizationsPanel", "InterpretationPanel"]) {
      const source = readFileSync(resolve(process.cwd(), `src/features/finishedIssueDialog/sections/resultsAnalysis/components/${panel}.jsx`), "utf8");
      expect(source).not.toMatch(/apiModelKey|modelApiKey/);
    }
    const view = readFileSync(resolve(process.cwd(), "src/features/finishedIssueDialog/sections/resultsAnalysis/components/ResultsAnalysisView.jsx"), "utf8");
    expect(view).not.toMatch(/waspas|apiModelKey|modelApiKey/i);
  });
  it("renders a new plugin through the shared renderer without a model-specific panel", () => {
    const descriptor = { descriptorVersion: 1, id: "new-plugin-profile", key: "new-plugin-profile", stage: "alternativeEvaluation",
      type: "heatmap", title: "Plugin profile", description: "Compare the recorded cells.",
      info: { details: "Recorded scale." }, controls: [], scale: { kind: "sequential", min: 0, max: 2 },
      data: { rows: [{ key: "a", label: "Alternative A" }], columns: [{ key: "c", label: "Criterion C" }], values: [[1]] } };
    const execution = { key: "base", modelApiKey: "unknown-plugin", stageAnalyses: {
      alternativeEvaluation: { analysis: { sections: [{ id: "profile", visualizations: [descriptor] }] } } } };
    const sections = buildModelAnalysisSections([execution]);
    const graph = sections[0].executions[0].visualizations[0];
    render(<AnalyticalGraph visualization={graph} dataView="analysis" />);
    expect(screen.getByText("Plugin profile")).toBeTruthy();
    expect(screen.getByText("Compare the recorded cells.")).toBeTruthy();
    expect(screen.getByText("Criterion C")).toBeTruthy();
    expect(buildModelAnalysisSections([execution], "criteriaWeighting")).toHaveLength(0);
  });
  it("renders a compatible plugin through the actual analysis panels", () => {
    const graph = { descriptorVersion: 1, id: "plugin-profile", key: "plugin-profile", stage: "alternativeEvaluation",
      type: "heatmap", title: "Plugin profile", description: "Compare recorded values.", controls: [],
      scale: { kind: "sequential", min: 0, max: 2 }, data: { rows: [{ key: "a", label: "Alternative A" }],
        columns: [{ key: "c", label: "Criterion C" }], values: [[1]] } };
    const execution = { key: "base", modelApiKey: "new-plugin", sourcePhase: 2, displayLabel: "Base",
      genericAnalysis: { interpretation: "General evidence" }, stageAnalyses: { alternativeEvaluation: { analysis: {
        facts: { interpretationPresentation: "verifiedMarkdownV1", sourcePhase: 2 }, interpretation: "Recorded plugin interpretation.",
        sections: [{ id: "profile", visualizations: [graph] }],
      } } } };
    render(<><VisualizationsPanel executions={[execution]} /><InterpretationPanel executions={[execution]} /></>);
    expect(screen.getByText("Plugin profile")).toBeTruthy();
    expect(screen.getByText("Criterion C")).toBeTruthy();
    expect(screen.getByText("Recorded plugin interpretation.")).toBeTruthy();
  });
  it("accepts zero to three distinct findings only for the selected phase", () => {
    const execution = { key: "base", sourcePhase: 2 };
    for (let count = 0; count <= 3; count++) {
      const cards = Array.from({ length: count }, (_, i) => ({ kind: String(i), title: "Fact", text: String(i) }));
      const facts = { keyFindingsVersion: 1, sourcePhase: 2, keyFindings: cards };
      const payload = { resultsAnalysis: { executions: [{ executionKey: "base", stageAnalyses: {
        alternativeEvaluation: { analysis: { facts } } } }] } };
      expect(selectDeclaredKeyFindings(payload, execution)).toEqual(cards);
      expect(selectDeclaredKeyFindings(payload, { ...execution, sourcePhase: 1 })).toEqual([]);
    }
  });
  it("shares WASPAS scales only for identical references, weights and balance", () => {
    const graph = { descriptorVersion: 1, id: "waspas-components", key: "waspas-components", type: "bar",
      data: { categories: ["A"], series: [{ key: "sum", label: "Sum", values: [1.5] }] } };
    const evidence = { version: 1, variant: "dss-range-1-to-2-v1", alternativeIds: ["a", "b"],
      criterionIds: ["x"], directions: ["max"], exactMatrix: [["1/1"], ["2/1"]], weights: [1], lambda: .5 };
    const execution = (key, e) => ({ key, modelApiKey: "waspas", rawOutput: { waspasRanking: e },
      stageAnalyses: { alternativeEvaluation: { analysis: { visualizations: [{ ...graph }] } } } });
    const axis = e => e.stageAnalyses.alternativeEvaluation.analysis.visualizations[0].valueAxis;
    expect(withComparableVisualizationScales([execution("base", evidence), execution("s", evidence)]).map(axis))
      .toEqual([{ min: 0, max: 2 }, { min: 0, max: 2 }]);
    expect(withComparableVisualizationScales([execution("base", evidence), execution("s", { ...evidence, lambda: 1 })]).map(axis))
      .toEqual([undefined, undefined]);
  });
});
