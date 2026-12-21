import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import WeightSensitivityPanel from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/WeightSensitivityPanel.jsx";

vi.mock("react-chartjs-2", () => ({ Line: ({ data, options }) => <canvas data-testid="canvas"
  data-series={JSON.stringify(data.datasets)} data-max={options.scales.y.max} /> }));

const alternatives = [{ id: "a", name: "Alpha" }, { id: "b", name: "Beta" }];
const criteria = [{ id: "c1", name: "Cost" }, { id: "c2", name: "Quality" }];
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const sample = (value, token = "snapshot") => ({ token: { snapshotHash: token }, entries: [{ weights: [0], scores: [value, 1.234567890123] }, { weights: [1], scores: [1, 0] }] });
function choose(name) {
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Criterion" }));
  fireEvent.click(screen.getByRole("option", { name }));
}

describe("shared weight sensitivity", () => {
  it.each(["light", "dark"])("keeps the chart and focus while rejecting late responses in %s", async mode => {
    const first = deferred(), second = deferred();
    const read = vi.fn((c) => c.id === "c1" ? first.promise : second.promise);
    const adapter = { criteria, alternatives, read, spec: { metricName: "score", metricLabel: "Score", preference: "higher", max: 2 } };
    render(<ThemeProvider theme={createTheme({ palette: { mode } })}><WeightSensitivityPanel adapter={adapter} scope="one" /></ThemeProvider>);
    const canvas = screen.getByTestId("canvas");
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    choose("Quality");
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    expect(read.mock.calls[0][2].aborted).toBe(true);
    expect(screen.getByTestId("canvas")).toBe(canvas);
    await act(async () => second.resolve(sample(.8123456789)));
    const table = screen.getByRole("table", { name: "Exact sample values" });
    expect(within(table).getByText("0.8123456789")).toBeTruthy();
    expect(within(table).getByText("1.234567890123")).toBeTruthy();
    await act(async () => first.resolve(sample(.123)));
    expect(within(table).queryByText("0.123")).toBeNull();
    const chart = screen.getByRole("group", { name: /Calculated score/ });
    chart.focus();
    fireEvent.keyDown(chart, { key: "End" });
    expect(within(chart).getByText(/Criterion weight 1/)).toBeTruthy();
    expect(canvas).toHaveAttribute("data-max", "2");
  });
  it("rejects a different snapshot and clears its cache", async () => {
    const read = vi.fn().mockResolvedValueOnce({ ...sample(.2), partial: true })
      .mockResolvedValueOnce(sample(.3, "changed")).mockResolvedValueOnce(sample(.4));
    const adapter = { criteria, alternatives, read, spec: { metricName: "Q", metricLabel: "Q", preference: "lower" } };
    const { rerender } = render(<WeightSensitivityPanel adapter={adapter} scope="one" />);
    await screen.findByText("Some sensitivity samples are unavailable.");
    choose("Quality");
    await screen.findByText(/official execution changed/);
    expect(screen.getByRole("table", { name: "Exact sample values" }).querySelector("tbody").children).toHaveLength(0);
    choose("Cost");
    await screen.findByText(/official execution changed/);
    expect(read).toHaveBeenCalledTimes(2);
    rerender(<WeightSensitivityPanel adapter={adapter} scope="two" />);
    await screen.findByText("0.4");
    expect(read).toHaveBeenCalledTimes(3);
  });
  it("retries an unavailable request", async () => {
    const read = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(sample(.7));
    const adapter = { criteria, alternatives, read, spec: { metricName: "Q", metricLabel: "Q", preference: "lower" } };
    render(<WeightSensitivityPanel adapter={adapter} scope="one" />);
    await screen.findByText("Weight sensitivity is unavailable.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText("0.7");
    expect(read).toHaveBeenCalledTimes(2);
  });
});
