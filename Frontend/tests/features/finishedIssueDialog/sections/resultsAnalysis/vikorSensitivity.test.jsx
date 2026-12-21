import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import { beforeEach, describe, expect, it, vi } from "vitest";
import VikorSensitivityPanel from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/VikorSensitivityPanel.jsx";
import { FinishedIssueDialogContext } from "../../../../../src/features/finishedIssueDialog/context/finishedIssueDialog.context";
import { evaluateVikorAt, readVikorSensitivity } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/vikorSensitivity.js";
import { getVikorLabExecution, supportsVikorWeightView } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/vikorLabExecution.js";

const api = vi.hoisted(() => ({ weightSensitivity: vi.fn() }));
vi.mock("../../../../../src/services/experimentalLab.service.js", () => ({ vikorStrategyClient: api }));
vi.mock("react-chartjs-2", () => ({
  Line: ({ data, options, ...props }) => <div data-testid="vikor-chart" aria-label={props["aria-label"]}
    data-series={JSON.stringify(data.datasets)} data-tooltip={String(options.plugins.tooltip.callbacks.label({ dataset: { label: "A" }, raw: { y: .12345678901234566 } }))} />,
}));

const execution = () => ({
  key: "base", modelApiKey: "vikor", sourcePhase: 2,
  stageAnalyses: { alternativeEvaluation: { apiModelKey: "vikor", analysis: { facts: {
    available: true, sourcePhase: 2, attemptId: "a".repeat(24), v: .75,
    criteria: [{ id: "c1", name: "Cost", weight: .35 }, { id: "c2", name: "Benefit", weight: .65 }],
    compromise: { status: "verified" },
    items: [{ id: "a", name: "A", s: 0, r: 1, q: .25 },
      { id: "b", name: "B", s: .5, r: .5, q: .5 }, { id: "c", name: "C", s: 1, r: 0, q: .75 }],
  } } } },
});
const token = { version: 1, stageResultId: "stage", executionAttemptId: "a".repeat(24), modelId: "model", snapshotHash: "b".repeat(64) };
const samples = () => [...new Set([...Array.from({ length: 11 }, (_, i) => i / 10), .35])].sort((a, b) => a - b)
  .map((weight) => ({ weight, scores: weight === .35 ? [.25, .5, .75] : [0, .4, 1], ranks: [1, 2, 3] }));
const page = (value = execution()) => <FinishedIssueDialogContext.Provider value={{ dialog: { payload: { issue: { id: "1".repeat(24) },
  criteria: { nodes: [{ id: "c1", expressionDomainId: "d" }, { id: "c2", expressionDomainId: "d" }] },
  expressionDomains: [{ id: "d", typeKey: "numericContinuous" }] } } }}>
  <VikorSensitivityPanel execution={value} />
</FinishedIssueDialogContext.Provider>;
beforeEach(() => {
  vi.resetAllMocks();
  api.weightSensitivity.mockResolvedValue({ success: true, data: { version: 1, base: token, v: .75,
    criterionId: "c1", alternativeIds: ["a", "b", "c"], samples: samples() } });
});

describe("VIKOR coefficient sensitivity", () => {
  it("uses fixed official flows for v and keeps conservative tie handling", () => {
    const contract = readVikorSensitivity(execution());
    expect(evaluateVikorAt(contract, 0).rows.map((x) => [x.id, x.q])).toEqual([["c", 0], ["b", .5], ["a", 1]]);
    expect(evaluateVikorAt(contract, 1).rows.map((x) => x.q)).toEqual([0, .5, 1]);
    expect(evaluateVikorAt(contract, .5)).toMatchObject({ status: "no-discrimination", compromise: null });
    expect(evaluateVikorAt(contract, .75).compromise).toBeNull();
    expect(evaluateVikorAt(contract, .9).compromise).toEqual({ c1: false, c2: true, ids: ["a", "b"] });
    expect(evaluateVikorAt(contract, -1)).toBeNull();
    expect(evaluateVikorAt({ lines: [{ id: "a", s: 0, r: 1 }, { id: "b", s: 1, r: 0 }],
      ds: 1, dr: 1 }, .5)).toMatchObject({ status: "no-discrimination", compromise: null });
  });

  it("rejects inconsistent evidence and withholds certification for DSS extensions", () => {
    const wrong = execution(); wrong.stageAnalyses.alternativeEvaluation.analysis.facts.items[0].q = .4;
    expect(readVikorSensitivity(wrong)).toBeNull();
    const phase = execution(); phase.sourcePhase = 1;
    expect(readVikorSensitivity(phase)).toBeNull();
    const flat = execution(); flat.stageAnalyses.alternativeEvaluation.analysis.facts.flatCriteriaActive = true;
    expect(evaluateVikorAt(readVikorSensitivity(flat), 1)).toMatchObject({ flat: true, compromise: null });
    const constant = execution();
    Object.assign(constant.stageAnalyses.alternativeEvaluation.analysis.facts, { flatCriteriaActive: true,
      method: "dss_flat_terms_extension", compromise: { status: "unavailable", reason: "dss_flat_terms_extension" },
      items: ["a", "b"].map(id => ({ id, name: id, s: 0, r: 0, q: 0 })) });
    expect(evaluateVikorAt(readVikorSensitivity(constant), .5))
      .toMatchObject({ status: "no-discrimination", compromise: null });
  });

  it.each(["light", "dark"])("shows interactive charts immediately in %s mode without Lab controls", async (mode) => {
    const user = userEvent.setup();
    render(<ThemeProvider theme={createTheme({ palette: { mode } })}>{page()}</ThemeProvider>);
    const chart = screen.getByLabelText("VIKOR Q by strategy coefficient");
    const series = JSON.parse(chart.dataset.series);
    expect(series[0].data).toHaveLength(101);
    expect(series[0].data[0]).toEqual({ x: 0, y: 1 });
    expect(series[0].data[100]).toEqual({ x: 1, y: 0 });
    expect(chart.dataset.tooltip).toContain("0.12345678901234566");
    expect(screen.queryByRole("button", { name: /explore|open experimental|view chart data/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/calculated crossings/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    await user.tab();
    expect(screen.getByRole("button", { name: "About Strategy sensitivity" })).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/criterion weights/);
    await user.keyboard("{Escape}");
    await user.tab();
    expect(screen.getByRole("group", { name: /strategy coefficient.*arrows/i })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByText(/Strategy coefficient \(v\) 0.01/)).toBeInTheDocument();
    await screen.findByLabelText("Calculated VIKOR Q by criterion weight");
    expect(api.weightSensitivity).toHaveBeenCalledWith("1".repeat(24),
      { criterionId: "c1", executionAttemptId: token.executionAttemptId, snapshotHash: undefined }, expect.any(AbortSignal));
  });

  it("binds subsequent criteria to the same snapshot and rejects stale samples", async () => {
    render(page());
    await screen.findByLabelText("Calculated VIKOR Q by criterion weight");
    api.weightSensitivity.mockResolvedValue({ success: true, data: { version: 1, base: { ...token, snapshotHash: "c".repeat(64) },
      v: .75, criterionId: "c2", alternativeIds: ["a", "b", "c"], samples: samples() } });
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Criterion" }));
    fireEvent.click(screen.getByRole("option", { name: "Benefit" }));
    await screen.findByText(/official execution changed/i);
    expect(api.weightSensitivity.mock.calls[1][1].snapshotHash).toBe(token.snapshotHash);
    expect(screen.queryByLabelText("Calculated VIKOR Q by criterion weight")).not.toBeInTheDocument();
  });

  it("reloads the issue when weight evidence is stale", async () => {
    const refresh = vi.fn();
    api.weightSensitivity.mockResolvedValue({ success: false, status: 409 });
    render(<FinishedIssueDialogContext.Provider value={{ dialog: { payload: { issue: { id: "1".repeat(24) },
      criteria: { nodes: [{ id: "c1", expressionDomainId: "d" }, { id: "c2", expressionDomainId: "d" }] },
      expressionDomains: [{ id: "d", typeKey: "numericContinuous" }] } }, lab: { refreshPayload: refresh } }}>
      <VikorSensitivityPanel execution={execution()} />
    </FinishedIssueDialogContext.Provider>);
    fireEvent.click(await screen.findByRole("button", { name: "Reload" }));
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("omits unsupported models, partial evidence and ambiguous redistribution", async () => {
    const { rerender } = render(page({ ...execution(), modelApiKey: "topsis" }));
    expect(screen.queryByText("Strategy sensitivity")).not.toBeInTheDocument();
    rerender(page({ ...execution(), sourcePhase: 1 }));
    expect(screen.queryByText("Strategy sensitivity")).not.toBeInTheDocument();
    const single = execution(); single.stageAnalyses.alternativeEvaluation.analysis.facts.criteria = [{ id: "only", name: "Only", weight: 1 }];
    rerender(page(single));
    expect(screen.queryByText("Weight Sensitivity")).not.toBeInTheDocument();
    await waitFor(() => expect(api.weightSensitivity).not.toHaveBeenCalled());
  });

  it("uses the official base for Lab availability independently of scenario selection", () => {
    const e = execution();
    const payload = { issue: { id: "1".repeat(24) }, models: { base: { technical: { apiModelKey: "vikor" } } },
      phaseResults: [{ stage: "alternativeEvaluation", phase: 2 }],
      resultsAnalysis: { executions: [{ executionKey: "base", stageAnalyses: e.stageAnalyses }] },
      scenarios: [{ id: "scenario" }] };
    expect(getVikorLabExecution(payload)).toBeNull();
    const newIssue = { ...payload.issue, experimentalLabCapability: { version: 1, contract: "vikorNumericWeightsV1" } };
    expect(getVikorLabExecution({ ...payload, issue: { ...newIssue, enableExperimentalLab: false } })).toBeNull();
    expect(getVikorLabExecution({ ...payload, issue: { ...newIssue, enableExperimentalLab: true } })).toMatchObject({ key: "base" });
    expect(getVikorLabExecution({ ...payload, issue: { ...newIssue, enableExperimentalLab: true },
      models: { base: { technical: { apiModelKey: "topsis" } } } })).toBeNull();
  });

  it("omits weight sensitivity for nonnumeric or nonexpert versioned criteria", () => {
    const facts = execution().stageAnalyses.alternativeEvaluation.analysis.facts;
    const payload = { issue: { inputContractVersion: 2 },
      criteria: { nodes: ["c1", "c2"].map((id) => ({ id, expressionDomainId: "d", evaluationMode: "expert" })) },
      expressionDomains: [{ id: "d", typeKey: "numericDiscrete" }] };
    expect(supportsVikorWeightView(payload, facts)).toBe(true);
    expect(supportsVikorWeightView({ ...payload, expressionDomains: [{ id: "d", typeKey: "linguistic" }] }, facts)).toBe(false);
    payload.criteria.nodes[1].evaluationMode = "objective";
    expect(supportsVikorWeightView(payload, facts)).toBe(false);
  });
});
