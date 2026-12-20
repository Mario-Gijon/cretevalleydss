import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AnalyticalGraph from "../../../src/components/analyticalGraphs/AnalyticalGraph.jsx";

vi.mock("react-chartjs-2", () => ({
  Bar: () => <canvas />, Line: () => <canvas />, Scatter: () => <canvas />,
  Pie: () => <canvas />, Radar: () => <canvas />,
}));

const bar = { key: "topsis-numeric-closeness", type: "bar", title: "Relative closeness",
  data: { categories: ["A", "B"], series: [{ key: "c", label: "C", values: [.4, .8] }] } };
const heatmap = { key: "topsis-collective-performance-profile", type: "heatmap", title: "Collective performance",
  scale: { min: 0, max: 1 }, data: { rows: [{ key: "a", label: "A" }],
    columns: [{ key: "b", label: "Quality", direction: "max" }, { key: "c", label: "Cost", direction: "min" }],
    values: [[.3, .7]], details: [[{ inputEvaluation: 42 }, { inputEvaluation: 12 }]] } };

describe("Analysis chart accessibility", () => {
  it("provides a focusable and touch-accessible data table without a disclosure", () => {
    render(<AnalyticalGraph visualization={bar} dataView="accessible" />);
    expect(screen.queryByText("View chart data")).not.toBeInTheDocument();
    const chart = screen.getByRole("group", { name: "Relative closeness chart and data" });
    chart.focus();
    expect(chart).toHaveFocus();
    expect(within(chart).getByRole("table", { name: "Relative closeness" })).toHaveTextContent("0.8");
    fireEvent.pointerDown(chart, { pointerType: "touch" });
    expect(chart).toHaveFocus();
  });

  it("uses native headers, direction text and focusable detail cells for matrices", () => {
    render(<AnalyticalGraph visualization={heatmap} dataView="accessible" />);
    const table = screen.getByRole("table", { name: "Collective performance" });
    expect(within(table).getAllByRole("columnheader")).toHaveLength(3);
    expect(within(table).getByText("Benefit")).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: /Cost/ })).toBeInTheDocument();
    expect(within(table).getByText("0.3").closest("[tabindex]")).toHaveAttribute("tabindex", "0");
    expect(screen.queryByText("View chart data")).not.toBeInTheDocument();
  });

  it("retains the existing disclosure outside Analysis and Lab", () => {
    render(<AnalyticalGraph visualization={bar} />);
    expect(screen.getByText("View chart data")).toBeInTheDocument();
  });
});
