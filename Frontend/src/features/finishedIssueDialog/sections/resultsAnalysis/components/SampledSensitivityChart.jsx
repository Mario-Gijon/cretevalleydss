import { useMemo, useRef, useState } from "react";
import { Box, Stack, useTheme } from "@mui/material";
import { Line } from "react-chartjs-2";
import { Chart as ChartJS, LinearScale, LineController, LineElement, PointElement, Legend, Tooltip } from "chart.js";
import { buildCartesianChartOptions } from "../../../../../components/analyticalGraphs/chartTheme.js";
import { buildSensitivitySeries } from "../logic/sensitivitySeries.js";

ChartJS.register(LinearScale, LineController, LineElement, PointElement, Legend, Tooltip);

// Canvas tooltips do not wrap automatically. Leave room for padding, the
// dataset color box and the caret, including at the chart's edges.
function wrapTooltipText(text, chart) {
  if (!chart?.ctx || !chart.width) return text;
  const { ctx } = chart;
  const maxWidth = Math.max(24, chart.width - 64);
  ctx.save();
  ctx.font = `${ChartJS.defaults.font.size}px ${ChartJS.defaults.font.family}`;
  const fits = (value) => ctx.measureText(value).width <= maxWidth;
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    const candidate = line ? `${line} ${word}` : word;
    if (fits(candidate)) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const character of word) {
      if (line && !fits(line + character)) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
  }
  if (line) lines.push(line);
  ctx.restore();
  return lines.length > 1 ? lines : text;
}

export default function SampledSensitivityChart({ alternatives, entries, xLabel, label, sampled = false,
  valueLabel, valueName, colorIds, yMin = 0, yMax = 1, sampleLabel = "weight", exactTable = false, children }) {
  const theme = useTheme();
  const chart = useRef(null);
  const [selected, setSelected] = useState(0);
  const datasets = useMemo(() => buildSensitivitySeries({
    alternativeIds: alternatives.map((a) => a.id), alternatives: alternatives.map((a) => a.name), colorIds,
  }, entries, 0), [alternatives, entries, colorIds]);
  const options = buildCartesianChartOptions({
    xAxis: { label: xLabel, min: 0, max: 1 }, yAxis: { label: valueLabel, min: yMin, max: yMax },
    tooltipLabel: (c) => wrapTooltipText(sampled
      ? `${c.dataset.label} · ${sampleLabel} ${String(c.raw.x)} · ${valueName} ${String(c.raw.y)}`
      : `${c.dataset.label} · ${valueName} ${String(c.raw.y)}`, c.chart),
  });
  options.scales.x = { ...options.scales.x, type: "linear", min: 0, max: 1 };
  for (const axis of Object.values(options.scales)) {
    axis.ticks = { ...axis.ticks, color: theme.palette.text.secondary };
    axis.title = { ...axis.title, color: theme.palette.text.primary };
    axis.grid = { ...axis.grid, color: theme.palette.divider };
    axis.border = { color: theme.palette.divider };
  }
  options.plugins.legend.labels.color = theme.palette.text.primary;
  if (!sampled) options.plugins.tooltip.callbacks.title = (items) => items.length
    ? wrapTooltipText(`${xLabel} ${String(items[0].raw.x)}`, items[0].chart) : "";
  // Pick a recorded x sample, never a value interpolated along a line.
  options.interaction = { mode: "index", axis: "x", intersect: false };
  options.animation = false;
  const activate = (index) => {
    const next = Math.max(0, Math.min(entries.length - 1, index));
    setSelected(next);
    const instance = chart.current;
    if (!instance?.scales?.x || !entries[next]) return;
    const active = datasets.flatMap((_, datasetIndex) => entries[next].scores[datasetIndex] == null ? [] : [{ datasetIndex, index: next }]);
    const position = { x: instance.scales.x.getPixelForValue(entries[next].weights[0]),
      y: instance.scales.y.getPixelForValue(entries[next].scores.find((v) => v != null) ?? 0) };
    instance.setActiveElements(active);
    instance.tooltip?.setActiveElements(active, position);
    instance.update("none");
  };
  const current = entries[Math.min(selected, entries.length - 1)];
  return <Stack spacing={1} tabIndex={0} role="group" aria-label={`${label}. Use left and right arrows to inspect points.`}
    onFocus={() => activate(selected)} onBlur={() => {
      if (!chart.current?.setActiveElements) return;
      chart.current.setActiveElements([]); chart.current.tooltip?.setActiveElements([], { x: 0, y: 0 });
      chart.current.update("none");
    }} onKeyDown={(event) => {
      const next = { ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: entries.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault(); activate(next);
    }} sx={{ minWidth: 0, "&:focus-visible": { outline: "2px solid", outlineColor: "secondary.main", outlineOffset: 2 } }}>
    <Box sx={{ width: "100%", height: { xs: 300, sm: 360 }, minWidth: 0 }}>
      <Line ref={chart} datasetIdKey="id" data={{ datasets }} options={options} role="img" aria-label={label} />
    </Box>
    <Box aria-live="polite" sx={{ position: "absolute", width: "1px", height: "1px", overflow: "hidden", clipPath: "inset(50%)" }}>
      {current && `${xLabel} ${String(current.weights[0])}. ${alternatives.map((a, i) => `${a.name}, ${valueName} ${current.scores[i] == null ? "unavailable" : String(current.scores[i])}`).join(". ")}`}
    </Box>
    {exactTable && <Box sx={{ position: "absolute", width: "1px", height: "1px", overflow: "hidden", clipPath: "inset(50%)" }}>
      <table aria-label="Exact sample values">
        <thead><tr><th scope="col">Criterion weight</th>{alternatives.map(a => <th key={a.id} scope="col">{a.name}</th>)}</tr></thead>
        <tbody>{entries.map(entry => <tr key={entry.weights[0]}><th scope="row">{String(entry.weights[0])}</th>
          {entry.scores.map((score, i) => <td key={alternatives[i].id}>{score == null ? "Unavailable" : String(score)}</td>)}</tr>)}</tbody>
      </table>
    </Box>}
    {children}
  </Stack>;
}
