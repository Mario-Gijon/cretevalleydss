import { useMemo, useState } from "react";
import { Box, Stack, Typography, useTheme } from "@mui/material";
import { Line } from "react-chartjs-2";
import { Chart as ChartJS, LinearScale, LineController, LineElement, PointElement, Legend, Tooltip } from "chart.js";
import { buildSensitivitySeries } from "../logic/sensitivitySeries.js";
import { buildCartesianChartOptions } from "../../../../../components/analyticalGraphs/chartTheme.js";

ChartJS.register(LinearScale, LineController, LineElement, PointElement, Legend, Tooltip);

export default function SensitivityChart({ contract, entries, index }) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);
  const sorted = useMemo(() => [...entries].sort((a, b) => a.weights[index] - b.weights[index]), [entries, index]);
  const datasets = useMemo(() => buildSensitivitySeries(contract, sorted, index), [contract, sorted, index]);
  const options = buildCartesianChartOptions({
    xAxis: { label: "Criterion weight" }, yAxis: { label: "Relative closeness (C)", min: 0, max: 1 },
    tooltipLabel: (context) => `${context.dataset.label} · weight ${context.raw.x} · C ${context.raw.y}`,
  });
  options.scales.x = { ...options.scales.x, type: "linear", min: 0, max: 1 };
  for (const axis of Object.values(options.scales)) {
    axis.ticks = { ...axis.ticks, color: theme.palette.text.secondary };
    axis.title = { ...axis.title, color: theme.palette.text.primary };
    axis.grid = { ...axis.grid, color: theme.palette.divider };
    axis.border = { color: theme.palette.divider };
  }
  options.plugins.legend.labels.color = theme.palette.text.primary;
  options.interaction = { mode: "nearest", intersect: true };
  options.animation = false;
  return <Stack spacing={1} sx={{ minWidth: 0 }}>
    <Typography variant="body2" color="text.secondary">Each line represents an alternative. Straight segments guide the eye between exact samples. Values between samples have not been calculated. Tooltips show exact samples only.</Typography>
    <Box sx={{ width: "100%", height: { xs: 300, sm: 360 }, minWidth: 0 }}>
      <Line datasetIdKey="id" data={{ datasets }} options={options} role="img" aria-label="Calculated relative closeness by criterion weight" />
    </Box>
    <Box component="details" onToggle={(e) => setExpanded(e.currentTarget.open)}>
      <Box component="summary" sx={{ cursor: "pointer" }}>Exact sample values</Box>
      {expanded && <Box sx={{ overflowX: "auto" }}>
        <Box component="table" sx={{ width: "100%", borderCollapse: "collapse", "& th, & td": { textAlign: "left", p: 0.75, borderBottom: "1px solid", borderColor: "divider" } }}>
          <thead><tr><th scope="col">Weight</th>{contract.alternatives.map((name, i) => <th scope="col" key={contract.alternativeIds[i]}>{name}</th>)}</tr></thead>
          <tbody>{sorted.map((entry) => <tr key={entry.hash}><th scope="row">{entry.weights[index]}</th>{entry.scores.map((score, i) => <td key={contract.alternativeIds[i]}>{score}</td>)}</tr>)}</tbody>
        </Box>
      </Box>}
    </Box>
  </Stack>;
}
