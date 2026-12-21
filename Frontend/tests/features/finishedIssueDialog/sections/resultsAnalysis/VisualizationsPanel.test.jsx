import { ThemeProvider, createTheme } from "@mui/material/styles";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../../../../src/features/finishedIssueDialog/graphs/components/AnalyticalScatterChart", () => ({
  AnalyticalScatterChart: ({ phase }) => <div data-testid="analytical-scatter" data-phase={phase} />,
}));
vi.mock("../../../../../src/features/finishedIssueDialog/graphs/components/ComparativeAnalyticalScatterChart", () => ({
  ComparativeAnalyticalScatterChart: ({ groups }) => <div data-testid="comparative-scatter">{groups.length}</div>,
}));
vi.mock("../../../../../src/features/finishedIssueDialog/graphs/components/AnalyticalConsensusLineChart", () => ({
  AnalyticalConsensusLineChart: () => <div>Consensus chart</div>,
}));
vi.mock("@mui/x-charts/BarChart", () => ({
  BarChart: ({ height, xAxis, series }) => <div data-testid="projected-distance-bars" data-height={height} data-labels={xAxis[0].data.join("|")} data-values={series[0].data.join("|")} />,
}));
vi.mock("../../../../../src/components/analyticalGraphs", () => ({
  AnalyticalGraph: ({ visualization, titleVariant }) => <div data-testid="analytical-graph" data-key={visualization?.key} data-title-variant={titleVariant}>{visualization?.key}</div>,
  HeatmapAnalyticalGraph: ({ visualization }) => <div data-testid="alternative-relationships-heatmap" data-phase={visualization?.phase} data-values={JSON.stringify(visualization?.data?.values)} data-labels={JSON.stringify(visualization?.data?.rows?.map((row) => row.label))}>{visualization?.data?.rows?.map((row) => row.label).join("|")}</div>,
}));

vi.mock("../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/CriterionSensitivity.jsx", () => ({
  default: () => <section aria-label="Weight Sensitivity">Weight Sensitivity</section>,
}));

import VisualizationsPanel from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/VisualizationsPanel.jsx";
import { buildGeneralVisualizationsLayout } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/buildGeneralVisualizationsLayout.js";

describe("VisualizationsPanel", () => {
  const rankingAnalysis = (values = [1, 2]) => ({ visualizations: [{ type: "rankingEvolution", data: { phases: [0, 1], series: [{ alternativeId: "a", label: "Alpha", values }] } }] });

  it("places non-consensus generic visualizations in a full-width vertical sequence", () => {
    const layout = buildGeneralVisualizationsLayout({
      expertCollectiveAvailable: true,
      alternativeRelationshipsAvailable: true,
    });

    expect(layout.primaryRow).toEqual(["expertCollective"]);
    expect(layout.primaryGridTemplateColumns).toBe("minmax(0, 1fr)");
    expect(layout.alternativeRelationshipsBelow).toBe(true);
  });

  it("places Expert, Consensus and relationships in full-width vertical order", () => {
    const layout = buildGeneralVisualizationsLayout({
      expertCollectiveAvailable: true,
      issueConsensusEnabled: true,
      consensusAvailable: true,
      alternativeRelationshipsAvailable: true,
    });

    expect(layout.primaryRow).toEqual(["expertCollective", "consensus"]);
    expect(layout.primaryGridTemplateColumns).toBe("minmax(0, 1fr)");
    expect(layout.alternativeRelationshipsBelow).toBe(true);
  });

  it("uses the available slot when an optional visualization is missing", () => {
    const onlyRelationships = buildGeneralVisualizationsLayout({
      alternativeRelationshipsAvailable: true,
    });
    const unavailableConsensus = buildGeneralVisualizationsLayout({
      expertCollectiveAvailable: true,
      issueConsensusEnabled: true,
      consensusAvailable: false,
      alternativeRelationshipsAvailable: true,
    });

    expect(onlyRelationships.primaryRow).toEqual([]);
    expect(onlyRelationships.primaryGridTemplateColumns).toBe("minmax(0, 1fr)");
    expect(onlyRelationships.alternativeRelationshipsBelow).toBe(true);
    expect(unavailableConsensus.primaryRow).toEqual(["expertCollective"]);
    expect(unavailableConsensus.alternativeRelationshipsBelow).toBe(true);
  });

  it("passes the selected execution phase to the stored scatter projection", () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <VisualizationsPanel
          visualizations={{
            mode: "single",
            singleScatter: { available: true, sourcePhase: 5, data: { 5: { expertPoints: [], collectivePoint: { x: 0, y: 0 } } } },
            consensus: { enabled: false },
          }}
        />
      </ThemeProvider>
    );

    expect(screen.getByTestId("analytical-scatter")).toHaveAttribute("data-phase", "5");
  });

  it("explains the consensus axes before rendering the phase chart", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      visualizations={{ mode: "single", consensus: { enabled: true, issueEnabled: true, available: true, graph: { labels: ["Initial", "Round 1"], data: [0.25, 0.7] } } }}
    /></ThemeProvider>);

    const title = screen.getByRole("heading", { name: "Consensus evolution" });
    const guide = screen.getByText(/Higher points mean more agreement/);
    expect(screen.queryByText(/vertical scale runs from 0% to 100%/)).not.toBeInTheDocument();
    const info = screen.getByRole("button", { name: "About Consensus evolution" });
    fireEvent.click(info);
    expect(screen.getByRole("tooltip")).toHaveTextContent(/vertical scale runs from 0% to 100%/);
    fireEvent.keyDown(info, { key: "Escape" });
    const chart = screen.getByText("Consensus chart");
    expect(title.compareDocumentPosition(guide) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(guide.compareDocumentPosition(chart) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("renders only the full-width projection for one coincident expert", () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <VisualizationsPanel
          visualizations={{
            mode: "single",
            singleScatter: { available: true, sourcePhase: 0, data: { 0: { expertPoints: [{ label: "Ada Lovelace", x: 0, y: 0 }], collectivePoint: { x: 0, y: 0 } } } },
            canonicalProjections: [{ key: "base", available: true, collectivePoint: { x: 0, y: 0 }, expertPoints: [{ label: "Ada Lovelace", identity: "expert-1", x: 0, y: 0 }] }],
            consensus: { enabled: false },
          }}
        />
      </ThemeProvider>
    );

    expect(screen.getByTestId("analytical-scatter")).toBeInTheDocument();
    expect(screen.queryByTestId("projected-distance-bars")).not.toBeInTheDocument();
    expect(screen.getByTestId("expert-collective-selected-view")).toHaveAttribute("data-view", "map");
    expect(screen.getByTestId("expert-collective-selected-view")).toHaveStyle({ width: "100%", minWidth: "0" });
    expect(screen.queryByRole("group", { name: "Expert collective representation" })).not.toBeInTheDocument();
  });

  it("renders one execution's model-specific descriptors in stored order after General visualizations", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[{ key: "base", displayLabel: "Base", modelName: "TOPSIS 2-tuple", alternativeEvaluationAnalysis: { analysis: { visualizations: [{ key: "model-bar", type: "bar" }, { key: "model-heatmap", type: "heatmap" }] } } }]}
      visualizations={{ mode: "single", consensus: { enabled: false } }}
    /></ThemeProvider>);

    expect(screen.getByText("General visualizations")).toBeInTheDocument();
    expect(screen.getByText("Alternative evaluation visualizations")).toBeInTheDocument();
    expect(screen.queryByText("TOPSIS 2-tuple")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("analytical-graph").map((graph) => graph.dataset.key)).toEqual(["model-bar", "model-heatmap"]);
  });

  it("renders criteria-weighting model visualizations before alternative-evaluation visualizations", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[{ key: "base", displayLabel: "Base", stageAnalyses: {
        criteriaWeighting: { analysis: { visualizations: [{ key: "criteria-chart", type: "bar" }] } },
        alternativeEvaluation: { analysis: { visualizations: [{ key: "alternative-chart", type: "line" }] } },
      } }]}
      visualizations={{ mode: "single", consensus: { enabled: false } }}
    /></ThemeProvider>);

    expect(screen.getByText("Criteria weighting visualizations").compareDocumentPosition(screen.getByText("Alternative evaluation visualizations")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByTestId("analytical-graph").map((graph) => graph.dataset.key)).toEqual(["criteria-chart", "alternative-chart"]);
  });

  it("renders model-owned TOPSIS descriptors through the shared alternative-evaluation pipeline", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[{
        key: "base",
        displayLabel: "Base",
        alternativeEvaluationAnalysis: { analysis: { sections: [
          { id: "topsis-collective-performance", title: "Collective performance", order: 0, visualizations: [{ key: "topsis-collective-performance-profile", type: "heatmap" }] },
          { id: "topsis-ideal-distance-geometry", title: "TOPSIS reference distances", order: 1, visualizations: [{ key: "topsis-numeric-ideal-distances", type: "scatter" }] },
          { id: "topsis-positive-distance-contributions", title: "Distance from the most desirable reference", order: 2, visualizations: [{ key: "topsis-positive-distance-contributions", type: "bar", stacked: true }] },
          { id: "topsis-negative-distance-contributions", title: "Distance from the least desirable reference", order: 3, visualizations: [{ key: "topsis-negative-distance-contributions", type: "bar", stacked: true }] },
        ] } },
      }]}
      visualizations={{ mode: "single", consensus: { enabled: false } }}
    /></ThemeProvider>);

    expect(screen.getAllByTestId("analytical-graph").map((graph) => graph.dataset.key)).toEqual([
      "topsis-collective-performance-profile",
      "topsis-numeric-ideal-distances",
      "topsis-positive-distance-contributions",
      "topsis-negative-distance-contributions",
    ]);
    expect(screen.getByText("Alternative evaluation visualizations")).toBeInTheDocument();
  });

  it("groups model visualizations by corresponding descriptor across executions", () => {
    render(<VisualizationsPanel executions={[
      { key: "base", displayLabel: "Base", alternativeEvaluationAnalysis: { analysis: { visualizations: [{ key: "base-chart", type: "bar" }] } } },
      { key: "scenario", displayLabel: "Scenario A", alternativeEvaluationAnalysis: { analysis: { visualizations: [{ key: "scenario-chart-1", type: "line" }, { key: "scenario-chart-2", type: "radar" }] } } },
    ]} visualizations={{ mode: "comparison", consensus: { enabled: false } }} />);
    expect(screen.getAllByTestId("analytical-graph").map((graph) => graph.dataset.key)).toEqual(["base-chart", "scenario-chart-1", "scenario-chart-2"]);
    expect(screen.getAllByTestId("visualization-unavailable-state")).toHaveLength(3);
  });

  it("uses a stronger semantic heading for multi-graph sections and no redundant heading for a singleton", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[{ key: "base", displayLabel: "Base", alternativeEvaluationAnalysis: { analysis: { sections: [
        { id: "multi", title: "Distance geometry", order: 0, visualizations: [{ key: "d-plus", type: "pie" }, { key: "d-minus", type: "pie" }] },
        { id: "single", title: "Standalone diagnostic", order: 1, visualizations: [{ key: "diagnostic", type: "bar" }] },
      ] } } }]}
      visualizations={{ mode: "single", consensus: { enabled: false } }}
    /></ThemeProvider>);

    expect(screen.getByRole("heading", { name: "Distance geometry" })).toHaveClass("MuiTypography-h6");
    expect(screen.getAllByTestId("analytical-graph").slice(0, 2)).toSatisfy((graphs) => graphs.every((graph) => graph.dataset.titleVariant === "subtitle1"));
    expect(screen.queryByText("Standalone diagnostic")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("analytical-graph")[2]).toHaveAttribute("data-title-variant", "h6");
  });

  it("stacks every direct child when generic section presentation requests it", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[{ key: "base", displayLabel: "Base", alternativeEvaluationAnalysis: { analysis: { sections: [{
        id: "stacked", title: "Sensitivity", order: 0, presentation: { layout: "stacked" },
        visualizations: [{ key: "one", type: "pie" }, { key: "two", type: "pie" }, { key: "three", type: "pie" }],
      }] } } }]}
      visualizations={{ mode: "single", consensus: { enabled: false } }}
    /></ThemeProvider>);

    expect(screen.getAllByTestId("semantic-section-pane-row")).toHaveLength(3);
    expect(screen.queryByTestId("semantic-section-pane-divider")).not.toBeInTheDocument();
  });

  it("uses the generic lead-full-width section layout before pairing remaining visualizations", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[{ key: "base", displayLabel: "Base", stageAnalyses: { criteriaWeighting: { analysis: { sections: [{
        id: "adjustment", title: "Adjustment", order: 0, presentation: { layout: "lead-full-width" },
        visualizations: [{ key: "map", type: "heatmap" }, { key: "expert-effort", type: "bar" }, { key: "criterion-effort", type: "bar" }],
      }] } } } }]}
      visualizations={{ mode: "single", consensus: { enabled: false } }}
    /></ThemeProvider>);

    expect(screen.getAllByTestId("semantic-section-pane-row")).toHaveLength(2);
    expect(screen.getAllByTestId("semantic-section-pane-row")[0].querySelectorAll("[data-testid='alternative-evaluation-visualization-pane']")).toHaveLength(1);
    expect(screen.getAllByTestId("semantic-section-pane-row")[1].querySelectorAll("[data-testid='alternative-evaluation-visualization-pane']")).toHaveLength(2);
    expect(screen.getAllByTestId("semantic-section-pane-divider")).toHaveLength(1);
  });

  it("omits an unavailable expert–collective visualization without leaving an empty slot", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      visualizations={{ mode: "single", singleScatter: { available: false, unavailableReason: "missing_analytical_projection" }, consensus: { enabled: false } }}
    /></ThemeProvider>);

    expect(screen.queryByText("No stored expert–collective analytical projection is available for this execution.")).not.toBeInTheDocument();
    expect(screen.queryByTestId("expert-collective-relationship")).not.toBeInTheDocument();
    expect(screen.queryByTestId("general-visualization-primary-row")).not.toBeInTheDocument();
  });

  it("applies packed compact and full-width spans to individual visualization cards", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[{ key: "base", displayLabel: "Base", modelName: "Base model", alternativeEvaluationAnalysis: { analysis: { visualizations: [
        { key: "compact", type: "pie", data: { items: [] } },
        { key: "normal", type: "radar", data: { axes: [] } },
        { key: "heavy", type: "line", data: { x: Array.from({ length: 8 }, (_, index) => index), series: [] } },
      ] } } }]}
      visualizations={{ mode: "single", consensus: { enabled: false } }}
    /></ThemeProvider>);

    expect(screen.getAllByTestId("alternative-evaluation-visualization-pane")).toHaveLength(3);
    expect(screen.getAllByTestId("semantic-section-pane-divider")).toHaveLength(1);
  });

  it("keeps related visualizations paired for one execution while preserving stacked metadata", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[{ key: "only", displayLabel: "Only", alternativeEvaluationAnalysis: { analysis: { sections: [
        { id: "generic-grid", title: "Generic grid", order: 0, visualizations: [{ key: "left", type: "pie" }, { key: "right", type: "pie" }] },
        { id: "generic-stacked", title: "Generic stacked", order: 1, presentation: { layout: "stacked" }, visualizations: [{ key: "top", type: "pie" }, { key: "bottom", type: "pie" }] },
      ] } } }]}
      visualizations={{ mode: "single", consensus: { enabled: false } }}
    /></ThemeProvider>);

    expect(screen.getAllByTestId("semantic-section-pane-divider")).toHaveLength(1);
    expect(screen.getAllByTestId("semantic-section-pane-row")).toHaveLength(3);
  });

  it("compares corresponding generic visualizations for two executions", () => {
    const sections = [{ id: "generic-comparison", title: "Generic comparison", order: 0, visualizations: [{ key: "first", type: "pie" }, { key: "second", type: "pie" }] }];
    render(<VisualizationsPanel executions={[
      { key: "left", displayLabel: "Left", alternativeEvaluationAnalysis: { analysis: { sections } } },
      { key: "right", displayLabel: "Right", alternativeEvaluationAnalysis: { analysis: { sections } } },
    ]} visualizations={{ mode: "comparison", consensus: { enabled: false } }} />);
    expect(screen.getAllByTestId("alternative-evaluation-visualization-pane")).toHaveLength(4);
    expect(screen.getAllByText("Left")).toHaveLength(2);
    expect(screen.getAllByText("Right")).toHaveLength(2);
  });

  it("keeps all three executions in each comparison", () => {
    const sectionFor = (key) => ({ key, displayLabel: key, alternativeEvaluationAnalysis: { analysis: { sections: [{ id: "shared", title: "Shared concept", visualizations: [{ key: "one", type: "pie" }, { key: "two", type: "pie" }] }] } } });
    render(<VisualizationsPanel executions={[sectionFor("First"), sectionFor("Second"), sectionFor("Third")]}
      visualizations={{ mode: "comparison", consensus: { enabled: false } }} />);
    expect(screen.getAllByTestId("alternative-evaluation-visualization-pane")).toHaveLength(6);
    for (const name of ["First", "Second", "Third"]) expect(screen.getAllByText(name)).toHaveLength(2);
  });

  it("shows unavailable execution model visualizations without fabricating graphs", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[
        { key: "base", displayLabel: "Base", modelName: "Base model", alternativeEvaluationAnalysis: { analysis: { visualizations: [{ key: "base-chart", type: "bar" }] } } },
        { key: "scenario", displayLabel: "Scenario A", modelName: "Scenario model", alternativeEvaluationAnalysis: { analysis: { visualizations: [] } } },
      ]}
      visualizations={{ mode: "single", consensus: { enabled: false } }}
    /></ThemeProvider>);

    expect(screen.getAllByTestId("analytical-graph")).toHaveLength(1);
    expect(screen.getAllByTestId("visualization-unavailable-state")).toHaveLength(1);
    expect(screen.queryByText("Expected behaviour")).not.toBeInTheDocument();
  });

  it("places Weight Sensitivity once after all alternative evaluation graphs in comparisons", () => {
    const section = { id: "result", title: "Result", visualizations: [{ key: "topsis-numeric-closeness", type: "bar" }, { key: "last-chart", type: "scatter" }] };
    const base = { key: "base", displayLabel: "Base", sensitivity: { issueId: "issue" }, alternativeEvaluationAnalysis: { analysis: { sections: [section] } } };
    const scenario = { key: "scenario", displayLabel: "Scenario", alternativeEvaluationAnalysis: { analysis: { sections: [section] } } };
    const { rerender } = render(<VisualizationsPanel executions={[base, scenario]} visualizations={{ mode: "comparison", consensus: { enabled: false } }} />);
    const sensitivity = screen.getByRole("region", { name: "Weight Sensitivity" });
    expect(screen.getAllByRole("region", { name: "Weight Sensitivity" })).toHaveLength(1);
    for (const graph of screen.getAllByTestId("analytical-graph")) {
      expect(graph.compareDocumentPosition(sensitivity) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    rerender(<VisualizationsPanel executions={[scenario]} visualizations={{ mode: "single", consensus: { enabled: false } }} />);
    expect(screen.queryByRole("region", { name: "Weight Sensitivity" })).not.toBeInTheDocument();
  });

  it("omits model-specific visualizations when no selected execution provides descriptors", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[{ key: "base", displayLabel: "Base", modelName: "Base model", alternativeEvaluationAnalysis: { analysis: { visualizations: [] } } }]}
      visualizations={{ mode: "single", consensus: { enabled: false } }}
    /></ThemeProvider>);

    expect(screen.queryByText("Alternative evaluation visualizations")).not.toBeInTheDocument();
    expect(screen.queryByTestId("analytical-graph")).not.toBeInTheDocument();
  });

  it("shows scatter, stored distances, and valid generic alternative relationships", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[{
        key: "base",
        displayLabel: "Base",
        genericAnalysis: {
          facts: { alternativeRelationships: { normalization: { degenerate: false }, unavailablePhases: [] } },
          visualizations: [{ type: "alternativeRelationships", phases: [{ phase: 1, alternatives: [{ alternativeId: "alpha", name: "Alpha", rank: 1 }, { alternativeId: "beta", name: "Beta", rank: 2 }], pairs: [{ leftAlternativeId: "alpha", rightAlternativeId: "beta", relativeSeparation: 0.23 }] }] }],
        },
      }]}
      visualizations={{
        mode: "single",
        singleScatter: { available: true, sourcePhase: 1, data: { 1: { expertPoints: [{ identity: "expert-1", label: "Expert 1", x: 0.2, y: 0.1 }, { identity: "expert-2", label: "Expert 2", x: -0.2, y: -0.1 }], collectivePoint: { x: 0, y: 0 } } } },
        canonicalProjections: [{ key: "base", available: true, displayLabel: "Base", collectivePoint: { x: 0, y: 0 }, expertPoints: [{ identity: "expert-1", label: "Expert 1", email: "expert01@cretevalley.test", x: 0.2, y: 0.1 }, { identity: "expert-2", label: "Expert 2", email: "expert02@cretevalley.test", x: -0.2, y: -0.1 }] }],
        consensus: { enabled: false },
      }}
    /></ThemeProvider>);

    expect(screen.getByTestId("analytical-scatter")).toBeInTheDocument();
    expect(screen.getByTestId("expert-collective-selected-view")).toHaveAttribute("data-view", "map");
    expect(screen.getByRole("group", { name: "Expert collective representation" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Map" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Distances" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByTestId("projected-distance-bars")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reset zoom" })).not.toBeInTheDocument();
    const matrix = screen.getByRole("table", { name: "Alternative relationships distance matrix" });
    expect(within(matrix).getAllByText("0.23")).toHaveLength(2);
    expect(screen.queryByRole("combobox", { name: "Phase" })).not.toBeInTheDocument();
    expect(screen.getByTestId("alternative-relationships-section")).toBeInTheDocument();
    const primaryRow = screen.getByTestId("general-visualization-primary-row");
    expect(primaryRow).toHaveAttribute("data-consensus-layout", "disabled");
    const relationshipRow = screen.getByTestId("alternative-relationships-secondary-row");
    expect(within(primaryRow).getAllByTestId("expert-collective-relationship")).toHaveLength(1);
    expect(within(relationshipRow).getByTestId("alternative-relationships-section")).toBeInTheDocument();
    expect(primaryRow.compareDocumentPosition(relationshipRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByTestId("alternative-relationships-section")).toHaveLength(1);
    expect(within(screen.getByTestId("alternative-relationships-section")).queryByTestId("alternative-relationship-scale")).not.toBeInTheDocument();
    expect(screen.getByText(/Lighter cells indicate closer results./)).toBeInTheDocument();
    expect(screen.queryByText("Relationship network")).not.toBeInTheDocument();
    expect(screen.getByText(/Points that are closer together are more similar/)).toBeInTheDocument();
    expect(screen.queryByText(/A shorter bar means a closer match/)).not.toBeInTheDocument();
    expect(screen.queryByText("Dispersion chart")).not.toBeInTheDocument();
    expect(screen.queryByText("Bar chart")).not.toBeInTheDocument();
    expect(screen.queryByText("Projected distance to collective")).not.toBeInTheDocument();
    expect(screen.queryByText("Base")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Distances" }));
    expect(screen.getByTestId("expert-collective-selected-view")).toHaveAttribute("data-view", "distances");
    expect(screen.queryByTestId("analytical-scatter")).not.toBeInTheDocument();
    expect(screen.getByTestId("projected-distance-bars")).toHaveAttribute("data-labels", "Expert 1|Expert 2");
    expect(screen.getByText(/A shorter bar means a closer match/)).toBeInTheDocument();
    expect(screen.queryByText(/Points that are closer together are more similar/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Map" }));
    expect(screen.getByTestId("expert-collective-selected-view")).toHaveAttribute("data-view", "map");
    expect(screen.getByTestId("analytical-scatter")).toBeInTheDocument();
    expect(screen.queryByTestId("projected-distance-bars")).not.toBeInTheDocument();
  });

  it("places consensus below Expert and keeps one relationship matrix last", () => {
    const alternatives = [
      { alternativeId: "alpha", name: "Alpha", rank: 1 },
      { alternativeId: "beta", name: "Beta", rank: 2 },
    ];
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[{
        key: "base",
        displayLabel: "Base",
        genericAnalysis: {
          facts: { alternativeRelationships: { normalization: { degenerate: false }, unavailablePhases: [] } },
          visualizations: [{ type: "alternativeRelationships", phases: [
            { phase: 0, alternatives, pairs: [{ leftAlternativeId: "alpha", rightAlternativeId: "beta", relativeSeparation: 0.2 }] },
            { phase: 1, alternatives, pairs: [{ leftAlternativeId: "alpha", rightAlternativeId: "beta", relativeSeparation: 0.4 }] },
          ] }],
        },
      }]}
      visualizations={{
        mode: "single",
        singleScatter: { available: true, sourcePhase: 1, data: { 1: { expertPoints: [], collectivePoint: { x: 0, y: 0 } } } },
        consensus: { enabled: true, issueEnabled: true, available: true, graph: { labels: ["Initial", "Round 1"], series: [{ data: [0.3, 0.7] }] } },
      }}
    /></ThemeProvider>);

    const primaryRow = screen.getByTestId("general-visualization-primary-row");
    const expert = within(primaryRow).getByTestId("expert-collective-relationship");
    const consensus = screen.getByTestId("consensus-level-visualization");
    const relationshipRow = screen.getByTestId("alternative-relationships-secondary-row");
    const relationships = within(relationshipRow).getByTestId("alternative-relationships-section");
    expect(expert.compareDocumentPosition(consensus) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(consensus.compareDocumentPosition(relationshipRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByTestId("alternative-relationships-section")).toHaveLength(1);
    expect(screen.getByRole("combobox", { name: "Phase" })).toBeInTheDocument();
    expect(within(relationships).getAllByText(/Lighter cells indicate closer results./).length).toBeGreaterThan(0);
  });

  it("does not render missing consensus or expert slots and still shows the relationship heatmap", () => {
    const alternatives = [
      { alternativeId: "alpha", name: "Alpha", rank: 1 },
      { alternativeId: "beta", name: "Beta", rank: 2 },
    ];
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[{
        key: "base",
        genericAnalysis: {
          facts: { alternativeRelationships: { normalization: { degenerate: false } } },
          visualizations: [{ type: "alternativeRelationships", phases: [{
            phase: 0,
            alternatives,
            pairs: [{ leftAlternativeId: "alpha", rightAlternativeId: "beta", relativeSeparation: 0.2 }],
          }] }],
        },
      }]}
      visualizations={{
        mode: "single",
        singleScatter: { available: false, unavailableReason: "missing_analytical_projection" },
        consensus: { enabled: false, issueEnabled: true, available: false },
      }}
    /></ThemeProvider>);

    expect(screen.queryByTestId("expert-collective-relationship")).not.toBeInTheDocument();
    expect(screen.queryByTestId("consensus-level-visualization")).not.toBeInTheDocument();
    expect(screen.queryByTestId("general-visualization-primary-row")).not.toBeInTheDocument();
    expect(screen.getByTestId("alternative-relationships-secondary-row")).toBeInTheDocument();
    expect(screen.getAllByTestId("alternative-relationships-section")).toHaveLength(1);
  });

  it("selects among phases within one execution and keeps execution relationships separate", () => {
    const alternatives = [
      { alternativeId: "a", name: "Alpha", rank: 1 },
      { alternativeId: "b", name: "Beta", rank: 2 },
    ];
    const relationship = (phase, separation) => ({
      phase,
      alternatives,
      pairs: [{ leftAlternativeId: "a", rightAlternativeId: "b", relativeSeparation: separation }],
    });
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[
        { key: "base", displayLabel: "Base execution", genericAnalysis: { facts: { alternativeRelationships: { normalization: { degenerate: false } } }, visualizations: [{ type: "alternativeRelationships", phases: [relationship(0, 0.2), relationship(1, 0.7)] }] } },
        { key: "scenario", displayLabel: "Scenario A", genericAnalysis: { facts: { alternativeRelationships: { normalization: { degenerate: false } } }, visualizations: [{ type: "alternativeRelationships", phases: [relationship(0, 0.4)] }] } },
      ]}
      visualizations={{
        mode: "comparison",
        consensus: { enabled: false },
        expertCollectiveComparison: { presentation: "unavailable", footerMessage: "No projections available." },
      }}
    /></ThemeProvider>);

    const matrices = screen.getAllByRole("table", { name: "Alternative relationships distance matrix" });
    expect(matrices).toHaveLength(2);
    expect(within(matrices[0]).getAllByText("0.7")).toHaveLength(2);
    expect(within(matrices[1]).getAllByText("0.4")).toHaveLength(2);
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Phase" }));
    fireEvent.click(screen.getByRole("option", { name: "Initial" }));
    expect(within(screen.getAllByRole("table", { name: "Alternative relationships distance matrix" })[0]).getAllByText("0.2")).toHaveLength(2);
  });

  it("renders partial relationship data with missing pairs distinct from zero", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[{
        key: "base",
        displayLabel: "Base",
        genericAnalysis: {
          facts: { alternativeRelationships: { normalization: { degenerate: false } } },
          visualizations: [{ type: "alternativeRelationships", phases: [{
            phase: 0,
            alternatives: [
              { alternativeId: "a", name: "Alpha", rank: 1 },
              { alternativeId: "b", name: "Beta", rank: 2 },
              { alternativeId: "c", name: "Gamma", rank: 3 },
            ],
            pairs: [{ leftAlternativeId: "a", rightAlternativeId: "b", relativeSeparation: 0 }],
          }] }],
        },
      }]}
      visualizations={{ mode: "single", consensus: { enabled: false } }}
    /></ThemeProvider>);

    const matrix = screen.getByRole("table", { name: "Alternative relationships distance matrix" });
    expect(within(matrix).getAllByText("0")).toHaveLength(5);
    expect(within(matrix).getAllByText("—")).toHaveLength(4);
    expect(screen.getByText(/Unavailable pairs are shown with a dash/)).toBeInTheDocument();
  });

  it("shows equal score values without assigning them a comparative color advantage", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[{
        key: "base",
        displayLabel: "Base",
        genericAnalysis: {
          facts: { alternativeRelationships: { normalization: { degenerate: false } } },
          visualizations: [{ type: "alternativeRelationships", phases: [{
            phase: 0,
            alternatives: [
              { alternativeId: "a", name: "Alpha", rank: 1 },
              { alternativeId: "b", name: "Beta", rank: 2 },
            ],
            pairs: [{ leftAlternativeId: "a", rightAlternativeId: "b", relativeSeparation: 0 }],
          }] }],
        },
      }]}
      visualizations={{ mode: "single", consensus: { enabled: false } }}
    /></ThemeProvider>);

    expect(screen.getByRole("table", { name: "Alternative relationships distance matrix" })).toBeInTheDocument();
    expect(screen.getByText(/All displayed distances are zero/)).toBeInTheDocument();
  });

  it("does not show a misleading chart for globally degenerate scores or absent descriptors", () => {
    const alternatives = [
      { alternativeId: "a", name: "Alpha", rank: 1 },
      { alternativeId: "b", name: "Beta", rank: 2 },
    ];
    const { rerender } = render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[{
        key: "base",
        displayLabel: "Base",
        genericAnalysis: {
          facts: { alternativeRelationships: { normalization: { degenerate: true } } },
          visualizations: [{ type: "alternativeRelationships", phases: [{ phase: 0, alternatives, pairs: [{ leftAlternativeId: "a", rightAlternativeId: "b", relativeSeparation: 0 }] }] }],
        },
      }]}
      visualizations={{ mode: "single", consensus: { enabled: false } }}
    /></ThemeProvider>);

    expect(screen.getByRole("table", { name: "Alternative relationships distance matrix" })).toBeInTheDocument();
    expect(screen.getByText(/All displayed distances are zero/)).toBeInTheDocument();

    rerender(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[{ key: "base", displayLabel: "Base", genericAnalysis: { visualizations: [] } }]}
      visualizations={{ mode: "single", consensus: { enabled: false } }}
    /></ThemeProvider>);
    expect(screen.queryByTestId("alternative-relationships-section")).not.toBeInTheDocument();
  });

  it("omits the relationship section for an empty descriptor and for a missing descriptor", () => {
    const { rerender } = render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[{ key: "base", displayLabel: "Base", genericAnalysis: { visualizations: [{ type: "alternativeRelationships", phases: [] }] } }]}
      visualizations={{ mode: "single", consensus: { enabled: false } }}
    /></ThemeProvider>);
    expect(screen.queryByTestId("alternative-relationships-section")).not.toBeInTheDocument();

    rerender(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[{ key: "base", displayLabel: "Base", genericAnalysis: { visualizations: [] } }]}
      visualizations={{ mode: "single", consensus: { enabled: false } }}
    /></ThemeProvider>);
    expect(screen.queryByTestId("alternative-relationships-section")).not.toBeInTheDocument();
  });

  it("keeps long alternative names and many alternatives available in the relationship matrix", () => {
    const alternatives = Array.from({ length: 12 }, (_, index) => ({
      alternativeId: `alternative-${index}`,
      name: `Alternative ${index} with a deliberately long display name`,
      rank: index + 1,
    }));
    const pairs = [];
    alternatives.forEach((left, index) => alternatives.slice(index + 1).forEach((right) => pairs.push({
      leftAlternativeId: left.alternativeId,
      rightAlternativeId: right.alternativeId,
      relativeSeparation: (index + 1) / 12,
    })));
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      executions={[{ key: "base", displayLabel: "Base", genericAnalysis: {
        facts: { alternativeRelationships: { normalization: { degenerate: false } } },
        visualizations: [{ type: "alternativeRelationships", phases: [{ phase: 0, alternatives, pairs }] },
      ] } }]}
      visualizations={{ mode: "single", consensus: { enabled: false } }}
    /></ThemeProvider>);

    const matrix = screen.getByRole("table", { name: "Alternative relationships distance matrix" });
    expect(within(matrix).getAllByRole("row")).toHaveLength(13);
    expect(within(matrix).getAllByText("0.083")).toHaveLength(22);
    expect(within(matrix).getByRole("rowheader", { name: /Alternative 11 with a deliberately long/ })).toBeInTheDocument();
  });

  it("shows only the available map without a selector when distances are unavailable", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      visualizations={{
        mode: "single",
        singleScatter: { available: true, sourcePhase: 1, data: { 1: { expertPoints: [{ identity: "expert-1", label: "Expert 1", x: 0.2, y: 0.1 }, { identity: "expert-2", label: "Expert 2", x: -0.2, y: -0.1 }], collectivePoint: { x: 0, y: 0 } } } },
        canonicalProjections: [{ key: "base", available: false, displayLabel: "Base", collectivePoint: null, expertPoints: [] }],
        consensus: { enabled: false, issueEnabled: false, available: false },
      }}
    /></ThemeProvider>);

    expect(screen.queryByRole("group", { name: "Expert collective representation" })).not.toBeInTheDocument();
    expect(screen.getByTestId("analytical-scatter")).toBeInTheDocument();
    expect(screen.getByText(/Points that are closer together are more similar/)).toBeInTheDocument();
    expect(screen.queryByTestId("projected-distance-bars")).not.toBeInTheDocument();
  });

  it("shows available distances directly when the projection map is unavailable", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      visualizations={{
        mode: "single",
        singleScatter: { available: false, unavailableReason: "missing_analytical_projection" },
        canonicalProjections: [{ key: "base", available: true, displayLabel: "Base", collectivePoint: { x: 0, y: 0 }, expertPoints: [{ identity: "expert-1", label: "Expert 1", x: 0.2, y: 0.1 }, { identity: "expert-2", label: "Expert 2", x: -0.2, y: -0.1 }] }],
        consensus: { enabled: false, issueEnabled: false, available: false },
      }}
    /></ThemeProvider>);

    expect(screen.queryByRole("group", { name: "Expert collective representation" })).not.toBeInTheDocument();
    expect(screen.getByTestId("expert-collective-selected-view")).toHaveAttribute("data-view", "distances");
    expect(screen.queryByTestId("analytical-scatter")).not.toBeInTheDocument();
    expect(screen.getByTestId("projected-distance-bars")).toBeInTheDocument();
    expect(screen.getByText(/A shorter bar means a closer match/)).toBeInTheDocument();
    expect(screen.queryByText(/Points that are closer together are more similar/)).not.toBeInTheDocument();
  });

  it("switches the comparison map and distances using expert identities from valid projections", () => {
    const canonicalProjections = [{
      key: "base",
      available: true,
      collectivePoint: { x: 0, y: 0 },
      expertPoints: [
        { identity: "expert-1", label: "Expert 1", x: 0.2, y: 0.1 },
        { identity: "expert-2", label: "Expert 2", x: -0.2, y: -0.1 },
      ],
    }];
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      visualizations={{
        mode: "comparison",
        canonicalProjections,
        expertCollectiveComparison: {
          available: true,
          presentation: "shared",
          sharedProjection: { id: "shared-projection" },
        },
        consensus: { enabled: false, issueEnabled: false, available: false },
      }}
    /></ThemeProvider>);

    expect(screen.getByTestId("comparative-scatter")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Map" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByTestId("projected-distance-bars")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Distances" }));
    expect(screen.queryByTestId("comparative-scatter")).not.toBeInTheDocument();
    expect(screen.getByTestId("projected-distance-bars")).toHaveAttribute("data-labels", "Expert 1|Expert 2");
  });

  it("does not render Reset zoom for scenario comparison relationships", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel
      visualizations={{
        mode: "comparison",
        expertCollectiveComparison: { presentation: "unavailable", footerMessage: "Unavailable" },
        consensus: { enabled: false },
      }}
    /></ThemeProvider>);

    expect(screen.queryByRole("heading", { name: "Expert–collective relationship" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reset zoom" })).not.toBeInTheDocument();
  });

  it("renders one shared Ranking evolution section with execution labels in selected order", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel executions={[{ key: "base", displayLabel: "Base", genericAnalysis: rankingAnalysis() }, { key: "test-1", displayLabel: "Test 1", genericAnalysis: rankingAnalysis([2, 1]) }]} visualizations={{ mode: "single", consensus: { enabled: false } }} /></ThemeProvider>);

    expect(screen.getAllByText("Ranking evolution")).toHaveLength(1);
    expect(screen.getByText(/Follow each alternative’s rank across phases/)).toBeInTheDocument();
    expect(screen.getAllByText("Base")[0]).toBeInTheDocument();
    expect(screen.getAllByText("Test 1")[0]).toBeInTheDocument();
    expect(screen.getAllByTestId("ranking-evolution-divider")).toHaveLength(1);
    expect(screen.getByTestId("ranking-evolution-comparison")).toHaveStyle({ overflowX: "hidden", overflowY: "hidden" });
  });

  it("adds one divider between each adjacent execution without changing order", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel executions={[{ key: "base", displayLabel: "Base", genericAnalysis: rankingAnalysis() }, { key: "test-1", displayLabel: "Test 1", genericAnalysis: rankingAnalysis() }, { key: "test-2", displayLabel: "Test 2", genericAnalysis: rankingAnalysis() }]} visualizations={{ mode: "single", consensus: { enabled: false } }} /></ThemeProvider>);

    expect(screen.getAllByTestId("ranking-evolution-divider")).toHaveLength(2);
    expect(screen.getAllByRole("heading", { level: 6 }).map((heading) => heading.textContent)).toEqual(["Base", "Test 1", "Test 2"]);
  });

  it("keeps a missing execution slot while rendering other ranking charts", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel executions={[{ key: "base", displayLabel: "Base", genericAnalysis: rankingAnalysis() }, { key: "missing", displayLabel: "Missing" }, { key: "test-2", displayLabel: "Test 2", genericAnalysis: rankingAnalysis() }]} visualizations={{ mode: "single", consensus: { enabled: false } }} /></ThemeProvider>);

    expect(
      within(screen.getByTestId("ranking-evolution-comparison")).getByText(
        "Visualization not applicable for this execution"
      )
    ).toBeInTheDocument();
    expect(screen.getAllByText("Alpha")).toHaveLength(2);
  });

  it("renders persisted stability and agreement data while ignoring process overview", () => {
    const futureAnalysis = {
      facts: { processOverview: { phaseCount: 3, leaderChangeCount: 2, stabilizationPhase: 2, consensus: { enabled: true, change: 0.3, reached: false }, participation: { completedCount: 2, totalCount: 2, completionRate: 1 } } },
      visualizations: [
        { type: "rankingEvolution", data: { phases: [0, 1], series: [{ alternativeId: "a", label: "Alpha", values: [1, 2] }] } },
        { type: "rankingStability", alternatives: [{ alternativeId: "a", name: "Alpha", initialRank: 1, finalRank: 2, bestRank: 1, worstRank: 3, totalMovement: 5, positionChangeCount: 2 }] },
        { type: "rankingAgreement", transitions: [{ fromPhase: 0, toPhase: 1, coefficient: -1 }, { fromPhase: 1, toPhase: 2, coefficient: 1 }], stabilizationPhase: 2 },
      ],
    };
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel executions={[{ key: "base", displayLabel: "Base", color: "#27d5e4", genericAnalysis: futureAnalysis }, { key: "test", displayLabel: "Test", genericAnalysis: { visualizations: [] } }]} visualizations={{ mode: "single", consensus: { enabled: false } }} /></ThemeProvider>);

    expect(screen.queryByText("Process overview")).not.toBeInTheDocument();
    expect(screen.getAllByText("Ranking stability")).toHaveLength(2);
    expect(screen.getByLabelText(/Alpha: initial rank 1, final rank 2, best rank 1, worst rank 3, total movement 5/)).toBeInTheDocument();
    expect(screen.getAllByText("Ranking similarity between rounds")).toHaveLength(2);
    expect(screen.getByLabelText("Initial to Round 1: -1.00")).toBeInTheDocument();
    expect(
      within(screen.getByTestId("ranking-temporal-card")).getAllByTestId(
        "visualization-unavailable-state"
      )
    ).toHaveLength(2);
  });

  it("hides future visualization sections when persisted analyses do not provide them", () => {
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel executions={[{ key: "base", displayLabel: "Base", genericAnalysis: rankingAnalysis() }]} visualizations={{ mode: "single", consensus: { enabled: false } }} /></ThemeProvider>);

    expect(screen.queryByText("Ranking stability")).not.toBeInTheDocument();
    expect(screen.queryByText("Ranking similarity between rounds")).not.toBeInTheDocument();
  });

  it("places both secondary visualizations side by side for one execution", () => {
    const genericAnalysis = { visualizations: [{ type: "rankingStability", alternatives: [] }, { type: "rankingAgreement", transitions: [{ fromPhase: 0, toPhase: 1, coefficient: 0 }] }] };
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel executions={[{ key: "base", displayLabel: "Base", genericAnalysis }]} visualizations={{ mode: "single", consensus: { enabled: false } }} /></ThemeProvider>);
    expect(screen.getByTestId("secondary-visualizations-single-layout")).toBeInTheDocument();
    expect(screen.getByText(/Best and Worst show the highest and lowest positions/)).toBeInTheDocument();
    expect(screen.getByText(/Values nearer one mean the order stayed more alike/)).toBeInTheDocument();
  });

  it("keeps secondary visualizations as separate rows for multiple executions", () => {
    const genericAnalysis = { visualizations: [{ type: "rankingStability", alternatives: [] }, { type: "rankingAgreement", transitions: [{ fromPhase: 0, toPhase: 1, coefficient: 0 }] }] };
    render(<ThemeProvider theme={createTheme()}><VisualizationsPanel executions={[{ key: "base", displayLabel: "Base", genericAnalysis }, { key: "test", displayLabel: "Test", genericAnalysis }]} visualizations={{ mode: "single", consensus: { enabled: false } }} /></ThemeProvider>);
    expect(screen.queryByTestId("secondary-visualizations-single-layout")).not.toBeInTheDocument();
    expect(screen.getByTestId("ranking-temporal-card")).toBeInTheDocument();
    expect(screen.getAllByTestId("ranking-stability")).toHaveLength(2);
    expect(screen.getAllByTestId("ranking-agreement")).toHaveLength(2);
  });
});
