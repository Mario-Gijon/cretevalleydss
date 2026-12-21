import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import AnalyticalGraph from "../../../../../src/components/analyticalGraphs/AnalyticalGraph.jsx";

vi.mock("../../../../../src/components/analyticalGraphs/components/BarAnalyticalGraph.jsx", () => ({
  default: () => <div>Chart</div>,
}));

it("filters the declared graph and its accessible table by series", () => {
  const visualization = { descriptorVersion: 1, id: "profile", key: "profile", type: "bar", title: "Profile",
    description: "Compare values.", controls: [{ kind: "seriesVisibility", label: "Visible series" }], scale: { kind: "score" },
    data: { categories: ["A"], series: [{ key: "first", label: "First", values: [1] }, { key: "second", label: "Second", values: [2] }] } };
  render(<AnalyticalGraph visualization={visualization} dataView="analysis" />);
  fireEvent.click(screen.getByRole("checkbox", { name: "Second" }));
  expect(screen.queryByRole("columnheader", { name: "Second" })).toBeNull();
  expect(screen.getByRole("checkbox", { name: "First" }).disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox", { name: "Second" }));
  expect(screen.getByRole("columnheader", { name: "Second" })).toBeTruthy();
});

it("rounds displayed heatmap cells while preserving their accessible precision", () => {
  const visualization = { descriptorVersion: 1, id: "profile", key: "profile", type: "heatmap", title: "Profile",
    description: "Compare values.", controls: [], scale: { kind: "sequential", min: 1, max: 2, displayDecimals: 2 },
    data: { rows: [{ key: "a", label: "A" }], columns: [{ key: "x", label: "X" }], values: [[1.234567]] } };
  render(<AnalyticalGraph visualization={visualization} dataView="analysis" />);
  expect(screen.getByText("1.23")).toBeTruthy();
  expect(screen.getByLabelText(/A, X: 1.234567/)).toBeTruthy();
});
