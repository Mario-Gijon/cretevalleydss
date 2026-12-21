import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AuthContext } from "../../../../../src/context/auth/auth.context";
import { FinishedIssueDialogContext } from "../../../../../src/features/finishedIssueDialog/context/finishedIssueDialog.context";
import ResultsAnalysisView from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/ResultsAnalysisView.jsx";

vi.mock("../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/VisualizationsPanel", () => ({
  default: ({ executions }) => <div>Visualizations for {executions[0].key}</div>,
}));
vi.mock("../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/InterpretationPanel", () => ({
  default: () => <div>Interpretation content</div>,
}));
vi.mock("../../../../../src/services/experimentalLab.service.js", () => ({
  vikorStrategyClient: { read: vi.fn().mockResolvedValue({ success: false }) },
}));

const base = { key: "base", modelApiKey: "vikor", sourcePhase: 1, stageAnalyses: {
  alternativeEvaluation: { apiModelKey: "vikor", analysis: { facts: {
    available: true, sourcePhase: 1, attemptId: "attempt", v: .75, compromise: { status: "verified" },
    items: [{ id: "a", name: "Alpha", s: 0, r: 1, q: .25 }, { id: "b", name: "Beta", s: 1, r: 0, q: .75 }],
  } } },
} };
const selection = { selectedExecutionKeys: ["scenario"], toggleExecution: vi.fn(), removeExecution: vi.fn(), setSelection: vi.fn() };
const data = { selected: [{ key: "scenario", displayLabel: "Saved scenario" }],
  selectableOptions: [{ key: "scenario", displayLabel: "Saved scenario", selectable: true }],
  selection: { label: "Viewing 1 execution", canAddMore: true }, visualizations: {} };

function Harness({ account }) {
  const [activeView, setActiveView] = useState("visualizations");
  const payload = { issue: { id: "issue", owner: { id: "owner" }, enableExperimentalLab: true,
    experimentalLabCapability: { version: 1, contract: "vikorNumericWeightsV1" } },
    models: { base: { technical: { apiModelKey: "vikor" } } },
    phaseResults: [{ stage: "alternativeEvaluation", phase: 1 }],
    resultsAnalysis: { executions: [{ executionKey: "base", stageAnalyses: base.stageAnalyses }] } };
  return <AuthContext.Provider value={{ value: { id: account } }}>
    <FinishedIssueDialogContext.Provider value={{ dialog: { payload }, lab: {} }}>
      <ResultsAnalysisView data={data} selection={selection} navigation={{ activeView, setActiveView, showLab: true, declaredLab: "vikorNumericWeightsV1" }} />
    </FinishedIssueDialogContext.Provider>
  </AuthContext.Provider>;
}

describe("VIKOR Lab navigation", () => {
  it.each(["owner", "participant"])("keeps %s in the base Lab independently of comparison", async (account) => {
    const user = userEvent.setup();
    render(<Harness account={account} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.getAttribute("aria-label"))).toEqual(["Visualizations", "Interpretation", "Experimental Lab"]);
    expect(screen.getByText("Visualizations for scenario")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /open experimental/i })).not.toBeInTheDocument();
    await user.click(tabs[1]);
    expect(screen.getByText("Interpretation content")).toBeInTheDocument();
    await user.click(tabs[2]);
    expect(screen.queryByRole("button", { name: "Executions" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /open experimental|close experimental/i })).not.toBeInTheDocument();
    const panel = screen.getByRole("tabpanel", { name: "Experimental Lab" });
    expect(within(panel).getByRole("heading", { name: "Inputs" })).toBeInTheDocument();
    expect(within(panel).getByRole("heading", { name: "Experimental Result" })).toBeInTheDocument();
    expect(within(panel).queryByRole("heading", { name: "Experimental Lab" })).not.toBeInTheDocument();
    expect(within(panel).queryByText(/Explore the VIKOR strategy coefficient/)).not.toBeInTheDocument();
    expect(within(panel).getByRole("spinbutton", { name: "Strategy coefficient (v)" })).toHaveValue(.75);
    if (account === "owner") expect(within(panel).getByRole("button", { name: "Save scenario" })).toBeDisabled();
    else expect(within(panel).queryByRole("button", { name: "Save scenario" })).not.toBeInTheDocument();
    await user.click(tabs[0]);
    expect(screen.getByText("Visualizations for scenario")).toBeInTheDocument();
  });
});
