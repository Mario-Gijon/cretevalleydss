import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { AnalyticalMatrixTable, MatrixValue } from "../../../src/components/analyticalGraphs/components/AnalyticalMatrixTable.jsx";

it("renders independent labeled axes and keeps a rectangular heatmap's values and absences intact", () => {
  const rows = [{ key: "a", label: "North" }, { key: "b", label: "South" }];
  const columns = [{ key: "price", label: "Cost" }, { key: "power", label: "Power" }, { key: "noise", label: "Noise" }];
  const values = [[0.4, null, 0.9], [0.2, 0.5, 0]];
  render(<AnalyticalMatrixTable rows={rows} columns={columns} label="Performance"
    renderCell={({ row, column, i, j }) => <MatrixValue description={`${row.label}, ${column.label}: ${values[i][j] ?? "Unavailable"}`}>
      {values[i][j] ?? "—"}
    </MatrixValue>} />);
  const table = within(screen.getByRole("table", { name: "Performance" }));
  expect(table.getAllByRole("columnheader")).toHaveLength(4);
  expect(table.getAllByRole("rowheader")).toHaveLength(2);
  expect(table.getAllByRole("cell")).toHaveLength(6);
  expect(table.getByLabelText("North, Cost: 0.4")).toHaveTextContent("0.4");
  expect(table.getByLabelText("North, Power: Unavailable")).toHaveTextContent("—");
  expect(table.getByLabelText("South, Noise: 0")).toHaveTextContent("0");
});
