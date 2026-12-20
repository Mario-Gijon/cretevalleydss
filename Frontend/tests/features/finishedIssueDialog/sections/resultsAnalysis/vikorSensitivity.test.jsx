import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import { describe, expect, it, vi } from "vitest";
import VikorSensitivityPanel from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/VikorSensitivityPanel.jsx";
import { evaluateVikorAt, readVikorSensitivity, vikorCrossings } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/vikorSensitivity.js";

vi.mock("react-chartjs-2", () => ({
  Line: ({ data }) => <div data-testid="vikor-chart" data-series={JSON.stringify(data.datasets)} />,
}));

const execution = () => ({
  key: "base", modelApiKey: "vikor", sourcePhase: 2,
  stageAnalyses: { alternativeEvaluation: { apiModelKey: "vikor", analysis: { facts: {
    available: true, sourcePhase: 2, attemptId: "attempt", v: .75,
    compromise: { status: "verified" },
    items: [
      { id: "a", name: "A", s: 0, r: 1, q: .25 },
      { id: "b", name: "B", s: .5, r: .5, q: .5 },
      { id: "c", name: "C", s: 1, r: 0, q: .75 },
    ],
  } } } },
});

describe("VIKOR coefficient sensitivity", () => {
  it("uses analytic crossings and conditions over fixed flows, including endpoints", () => {
    const contract = readVikorSensitivity(execution());
    expect(contract).not.toBeNull();
    expect(evaluateVikorAt(contract, 0).rows.map((x) => [x.id, x.q])).toEqual([["c", 0], ["b", .5], ["a", 1]]);
    expect(evaluateVikorAt(contract, 1).rows.map((x) => x.q)).toEqual([0, .5, 1]);
    expect(evaluateVikorAt(contract, 1).compromise).toBeNull(); // Boundary withheld in floating-point preview.
    expect(evaluateVikorAt(contract, .5)).toMatchObject({ status: "shared-lead", compromise: null });
    expect(vikorCrossings(contract)).toEqual(expect.arrayContaining([
      expect.objectContaining({ v: .5, kind: "order", ids: ["a", "c"] }),
      expect.objectContaining({ v: .25, kind: "advantage", ids: ["a", "c"] }),
    ]));
    expect(evaluateVikorAt(contract, .75).compromise).toBeNull();
    expect(evaluateVikorAt(contract, .9).compromise).toEqual({ c1: false, c2: true, ids: ["a", "b"] });
    expect(evaluateVikorAt(contract, -1)).toBeNull();
  });

  it("rejects inconsistent evidence and withholds certification for DSS extensions", () => {
    const wrong = execution();
    wrong.stageAnalyses.alternativeEvaluation.analysis.facts.items[0].q = .4;
    expect(readVikorSensitivity(wrong)).toBeNull();
    const phase = execution(); phase.sourcePhase = 1;
    expect(readVikorSensitivity(phase)).toBeNull();
    const flat = execution();
    const facts = flat.stageAnalyses.alternativeEvaluation.analysis.facts;
    facts.flatCriteriaActive = true;
    const result = evaluateVikorAt(readVikorSensitivity(flat), 1);
    expect(result).toMatchObject({ flat: true, compromise: null });
    const constant = { lines: [{ id: "a", s: 0, r: 0 }, { id: "b", s: 0, r: 1 }], ds: 0, dr: 1 };
    expect(evaluateVikorAt(constant, 1).status).toBe("no-discrimination");
  });

  it("opens only by choice and previews without saving or calling a service", () => {
    render(<VikorSensitivityPanel execution={{ ...execution(), fullLabel: "Base · VIKOR" }} />);
    expect(screen.getByText("Base · VIKOR")).toBeInTheDocument();
    expect(screen.queryByTestId("vikor-chart")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Explore v sensitivity" }));
    const chart = screen.getByTestId("vikor-chart");
    expect(JSON.parse(chart.dataset.series)[0].data).toEqual([{ x: 0, y: 1 }, { x: 1, y: 0 }]);
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open experimental VIKOR Lab" }));
    const input = screen.getByRole("spinbutton", { name: "Strategy coefficient (v)" });
    fireEvent.change(input, { target: { value: "0.5" } });
    expect(screen.getByText(/leading values are equal/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reset to official v" }));
    expect(input).toHaveValue(.75);
    expect(screen.getByText(/official execution remains unchanged/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /save/i })).not.toBeInTheDocument();
  });

  it("does not render a different model or a partial historical execution", () => {
    const { rerender } = render(<VikorSensitivityPanel execution={{ ...execution(), modelApiKey: "topsis" }} />);
    expect(screen.queryByText("VIKOR sensitivity")).not.toBeInTheDocument();
    rerender(<VikorSensitivityPanel execution={{ ...execution(), sourcePhase: 1 }} />);
    expect(screen.queryByText("VIKOR sensitivity")).not.toBeInTheDocument();
  });

  it.each(["light", "dark"])("supports keyboard preview in the %s theme", async (mode) => {
    const user = userEvent.setup();
    render(<ThemeProvider theme={createTheme({ palette: { mode } })}>
      <VikorSensitivityPanel execution={execution()} />
    </ThemeProvider>);
    await user.tab();
    expect(screen.getByRole("button", { name: "Explore v sensitivity" })).toHaveFocus();
    await user.keyboard("{Enter}");
    const open = screen.getByRole("button", { name: "Open experimental VIKOR Lab" });
    open.focus();
    await user.keyboard("{Enter}");
    const input = screen.getByRole("spinbutton", { name: "Strategy coefficient (v)" });
    await user.click(input);
    await user.clear(input);
    await user.type(input, "0.5");
    await user.tab();
    expect(screen.getByText(/leading values are equal/)).toBeInTheDocument();
  });
});
