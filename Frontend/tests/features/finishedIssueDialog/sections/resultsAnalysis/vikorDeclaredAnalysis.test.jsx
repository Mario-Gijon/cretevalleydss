import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { analysisPanelsFor } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/legacyAnalysisAdapters.jsx";
import { compareVisualizationScales } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/compareVisualizationScales.js";
import { readDeclaredAffine } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/declaredAffineSensitivity.js";
import { FinishedIssueDialogContext } from "../../../../../src/features/finishedIssueDialog/context/finishedIssueDialog.context";

const api = vi.hoisted(() => ({ weightSensitivity: vi.fn() }));
vi.mock("../../../../../src/services/experimentalLab.service.js", () => ({ vikorStrategyClient: api }));
vi.mock("react-chartjs-2", () => ({ Line: ({ data, options, ...props }) =>
  <div aria-label={props["aria-label"]} data-series={JSON.stringify(data.datasets)}
    data-point={options.elements?.point?.radius ?? 0} /> }));

const facts = {
  available: true, sourcePhase: 2, attemptId: "a".repeat(24), v: .5,
  criteria: [{ id: "c1", name: "Cost", weight: .4 }, { id: "c2", name: "Access", weight: .6 }],
  items: [{ id: "a", name: "Alpha", q: .5 }, { id: "b", name: "Beta", q: .5 }],
  analysisCapabilities: ["affineStrategySensitivityV1", "criterionWeightSensitivityV1"],
  affineSensitivity: { version: 1, title: "Strategy sensitivity", description: "Compare the fixed inputs.",
    info: "Lower values rank ahead.", parameter: { label: "Strategy (v)", value: .5 },
    metric: { label: "Index", name: "Q", min: 0, max: 1, preference: "lower" },
    lines: [{ id: "a", name: "Alpha", atZero: 1, atOne: 0, recorded: .5 },
      { id: "b", name: "Beta", atZero: 0, atOne: 1, recorded: .5 }] },
  weightSensitivity: { version: 1, transport: "vikorWeightsV1", metricLabel: "VIKOR index (Q)",
    metricName: "Q", recordedField: "q", preference: "lower", fixedParameter: { key: "v", value: .5 } },
};
const execution = { key: "base", modelApiKey: "unknown-compatible-plugin", sourcePhase: 2,
  stageAnalyses: { alternativeEvaluation: { analysis: { facts } } } };

describe("declared analytical capabilities", () => {
  it("renders an unknown compatible plugin with the shared affine panel", () => {
    const panels = analysisPanelsFor([execution], "alternativeEvaluation");
    expect(panels).toHaveLength(2);
    const { Component } = panels[0];
    render(<Component execution={execution} />);
    const graph = screen.getByRole("group", { name: /Strategy sensitivity/ }).querySelector("[data-series]");
    expect(JSON.parse(graph.dataset.series)[0].data).toEqual([{ x: 0, y: 1 }, { x: .5, y: .5 }, { x: 1, y: 0 }]);
    expect(readDeclaredAffine({ ...execution, sourcePhase: 1 })).toBeNull();
    const wrong = structuredClone(execution); wrong.stageAnalyses.alternativeEvaluation.analysis.facts.affineSensitivity.lines[0].recorded = .2;
    expect(readDeclaredAffine(wrong)).toBeNull();
  });
  it("loads read-only weight samples with Lab off for numeric base evidence", async () => {
    const payload = { issue: { id: "1".repeat(24), enableExperimentalLab: true, inputContractVersion: 2,
      experimentalLabCapability: { version: 1, contract: "vikorNumericWeightsV1" } },
      criteria: { nodes: ["c1", "c2"].map(id => ({ id, expressionDomainId: "d", evaluationMode: "expert" })) },
      expressionDomains: [{ id: "d", typeKey: "numericContinuous" }] };
    const base = { version: 1, stageResultId: "s", executionAttemptId: facts.attemptId, modelId: "m", snapshotHash: "b".repeat(64) };
    api.weightSensitivity.mockResolvedValue({ success: true, data: { version: 1, base, v: .5, criterionId: "c1",
      alternativeIds: ["a", "b"], samples: [...new Set([...Array.from({ length: 11 }, (_, i) => i / 10), .4])].sort((a,b) => a-b)
        .map(weight => ({ weight, scores: [.5, .5], ranks: [1, 1] })) } });
    const vikorExecution = { ...execution, modelApiKey: "vikor" };
    const Component = analysisPanelsFor([vikorExecution], "alternativeEvaluation")[1].Component;
    const page = p => <FinishedIssueDialogContext.Provider value={{ dialog: { payload: p } }}><Component execution={vikorExecution} /></FinishedIssueDialogContext.Provider>;
    const { rerender } = render(page({ ...payload, issue: { ...payload.issue, enableExperimentalLab: false, experimentalLabCapability: null } }));
    await screen.findByLabelText("VIKOR index (Q) by criterion weight");
    expect(api.weightSensitivity).toHaveBeenCalledOnce();
    rerender(page({ ...payload, issue: { ...payload.issue, experimentalLabCapability: null } }));
    expect(api.weightSensitivity).toHaveBeenCalledOnce();
    rerender(page(payload));
    await waitFor(() => expect(api.weightSensitivity).toHaveBeenCalledTimes(2));
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Criterion" }));
    expect(screen.getByRole("option", { name: "Access" })).toBeTruthy();
  });
  it("only shares explicitly matching reference scales", () => {
    const graph = { descriptorVersion: 1, type: "bar", orientation: "horizontal",
      scale: { kind: "sequential", min: 0, max: 1, comparison: { method: "test-v1", reference: "a" } } };
    const entries = [graph, structuredClone(graph)].map(visualization => ({ visualization }));
    expect(compareVisualizationScales({ executions: [{}, {}], entries }).entries[0].visualization.xAxis).toEqual({ min: 0, max: 1 });
    entries[1].visualization.scale.comparison.reference = "b";
    expect(compareVisualizationScales({ executions: [{}, {}], entries }).warning).toMatch(/independently/);
  });
  it("keeps the common views independent of model identity", () => {
    for (const file of ["VisualizationsPanel", "InterpretationPanel", "ResultsAnalysisView"]) {
      const source = readFileSync(resolve(process.cwd(), "src/features/finishedIssueDialog/sections/resultsAnalysis/components/" + file + ".jsx"), "utf8");
      expect(source).not.toMatch(/apiModelKey|modelApiKey|vikor|waspas|topsis/i);
    }
  });
});
