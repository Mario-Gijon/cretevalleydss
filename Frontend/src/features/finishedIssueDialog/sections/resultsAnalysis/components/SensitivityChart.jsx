import { useMemo, useState } from "react";
import { Box, FormControl, InputLabel, MenuItem, Select, Stack, Typography } from "@mui/material";
import { Line } from "react-chartjs-2";
import { Chart as ChartJS, LinearScale, LineController, LineElement, PointElement, Legend, Tooltip } from "chart.js";
import { buildSensitivitySeries } from "../logic/sensitivitySeries.js";
import { buildCartesianChartOptions } from "../../../../../components/analyticalGraphs/chartTheme.js";

ChartJS.register(LinearScale, LineController, LineElement, PointElement, Legend, Tooltip);


export default function SensitivityChart({ contract, entries, index }) {
  const [picked, setPicked] = useState(null);
  const sorted = useMemo(() => [...entries].sort((a, b) => a.weights[index] - b.weights[index]), [entries, index]);
  const datasets = useMemo(() => buildSensitivitySeries(contract, sorted, index), [contract, sorted, index]);
  const current = sorted.find((entry) => entry.weights[index] === picked) || sorted.at(-1);
  const options = buildCartesianChartOptions({
    xAxis: { label: "Criterion weight" }, yAxis: { label: "Relative closeness (C)", min: 0, max: 1 },
    tooltipLabel: (context) => `${context.dataset.label} · weight ${context.raw.x} · C ${context.raw.y}`,
  });
  options.scales.x = { ...options.scales.x, type: "linear", min: 0, max: 1, grid: { display: true, color: "rgba(255,255,255,.1)" } };
  options.plugins.legend.labels.usePointStyle = true;
  options.interaction = { mode: "nearest", intersect: true };
  options.onClick = (_event, elements) => {
    if (elements.length) setPicked(datasets[elements[0].datasetIndex].data[elements[0].index].x);
  };
  return <Stack spacing={1} sx={{ minWidth: 0 }}>
    <Typography variant="subtitle1" fontWeight={700}>Calculated weight results</Typography>
    <Typography variant="body2" color="text.secondary">Points are exact model results. Dashed straight segments are visual guides and do not represent calculated results between points.</Typography>
    <Box sx={{ width: "100%", height: { xs: 280, sm: 340 }, minWidth: 0 }}>
      <Line datasetIdKey="id" data={{ datasets }} options={options} role="img" aria-label="Calculated relative closeness by criterion weight" />
    </Box>
    <FormControl size="small" sx={{ width: { xs: "100%", sm: 280 } }}>
      <InputLabel id="sensitivity-sample-label">Calculated weight</InputLabel>
      <Select labelId="sensitivity-sample-label" label="Calculated weight" value={current?.weights[index] ?? ""}
        onChange={(event) => setPicked(Number(event.target.value))}>
        {sorted.map((entry) => <MenuItem key={entry.weights[index]} value={entry.weights[index]}>{entry.weights[index]}</MenuItem>)}
      </Select>
    </FormControl>
    {current && <Box sx={{ overflowX: "auto" }}>
      <Box component="table" aria-label="Calculated scores at selected weight" sx={{ width: "100%", borderCollapse: "collapse",
        "& th, & td": { textAlign: "left", borderBottom: "1px solid", borderColor: "divider", p: 0.75 } }}>
        <thead><tr><th scope="col">Alternative</th><th scope="col">Weight</th><th scope="col">C</th></tr></thead>
        <tbody>{contract.alternatives.map((name, i) => <tr key={contract.alternativeIds[i]}>
          <th scope="row">{name}</th><td>{current.weights[index]}</td><td>{current.scores[i]}</td>
        </tr>)}</tbody>
      </Box>
    </Box>}
  </Stack>;
}
