import { fireEvent, render, screen, within } from "@testing-library/react";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import { describe, expect, it, vi } from "vitest";
import SampledSensitivityChart from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/components/SampledSensitivityChart.jsx";

const chartOptions = vi.hoisted(() => ({ current: null }));
vi.mock("react-chartjs-2", () => ({
  Line: ({ data, options }) => {
    chartOptions.current = options;
    return <div data-testid="line" data-series={JSON.stringify(data.datasets)}
    data-interaction={JSON.stringify(options.interaction)}
    data-y-max={options.scales.y.max} data-text={options.plugins.legend.labels.color}>
    {options.plugins.tooltip.callbacks.label({ dataset: data.datasets[0], raw: data.datasets[0].data[2] ?? data.datasets[0].data[0] })}
    </div>;
  },
}));

const alternatives = [{ id: "a", name: "North" }, { id: "b", name: "South" }];
const entries = [
  { weights: [0], scores: [0.2, 0.4] },
  { weights: [0.5], scores: [null, 0.6] },
  { weights: [1], scores: [0.8123456789, 0.3] },
];
describe("Shared Weight Sensitivity chart", () => {
  it("wraps long tooltip text within a narrow canvas while retaining exact samples", () => {
    const longName = "Northern regional alternative with a long name";
    const score = 0.8123456789012345;
    const data = [{ weights: [0.1234567890123456], scores: [score] }];
    render(<ThemeProvider theme={createTheme()}><SampledSensitivityChart
      alternatives={[{ id: "a", name: longName }]} entries={data} sampled exactTable
      xLabel="Criterion weight" label="Calculated values" valueLabel="Value" valueName="score" />
    </ThemeProvider>);
    const ctx = { save: vi.fn(), restore: vi.fn(), measureText: text => ({ width: text.length * 7 }) };
    const item = { dataset: { label: longName }, raw: { x: data[0].weights[0], y: score }, chart: { width: 300, ctx } };
    const label = chartOptions.current.plugins.tooltip.callbacks.label;
    const lines = label(item);
    expect(Array.isArray(lines)).toBe(true);
    expect(lines.every(line => line.length * 7 <= 236)).toBe(true);
    expect(lines.join(" ")).toBe(`${longName} · weight ${data[0].weights[0]} · score ${score}`);
    expect(label({ ...item, chart: { width: 1440, ctx } })).toBe(lines.join(" "));
    const table = screen.getByRole("table", { name: "Exact sample values" });
    expect(within(table).getByRole("cell", { name: String(score) })).toBeInTheDocument();
    expect(within(table).getByRole("rowheader", { name: String(data[0].weights[0]) })).toBeInTheDocument();
    expect(ctx.save).toHaveBeenCalledTimes(2);
    expect(ctx.restore).toHaveBeenCalledTimes(2);
  });
  it.each(["light", "dark"])("draws marker-free solid lines with gaps and exact tooltips in %s", (mode) => {
    const theme = createTheme({ palette: { mode } });
    render(<ThemeProvider theme={theme}><SampledSensitivityChart alternatives={alternatives} entries={entries}
      sampled xLabel="Criterion weight" label="Calculated values" valueLabel="Value" valueName="score" yMax={2} /></ThemeProvider>);
    const line = screen.getByTestId("line");
    for (const series of JSON.parse(line.dataset.series)) expect(series).toMatchObject({
      pointRadius: 0, pointHoverRadius: 0, borderDash: [], spanGaps: false, tension: 0,
    });
    expect(JSON.parse(line.dataset.series)[0].data[1]).toEqual({ x: 0.5, y: null });
    expect(JSON.parse(line.dataset.interaction)).toEqual({ mode: "index", axis: "x", intersect: false });
    expect(line).toHaveAttribute("data-y-max", "2");
    expect(line).toHaveAttribute("data-text", theme.palette.text.primary);
    expect(line).toHaveTextContent("North · weight 1 · score 0.8123456789");
    const keyboard = screen.getByRole("group", { name: /Calculated values/ });
    fireEvent.keyDown(keyboard, { key: "End" });
    expect(within(keyboard).getByText(/Criterion weight 1\. North, score 0.8123456789/)).toBeInTheDocument();
    fireEvent.keyDown(keyboard, { key: "ArrowLeft" });
    expect(within(keyboard).getByText(/Criterion weight 0.5\. North, score unavailable/)).toBeInTheDocument();
  });
});
