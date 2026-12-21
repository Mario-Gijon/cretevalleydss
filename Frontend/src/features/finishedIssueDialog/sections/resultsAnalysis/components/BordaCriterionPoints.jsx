import { useState } from "react";
import { Box, Stack, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from "@mui/material";
import { chartColor } from "../../../../../components/analyticalGraphs/chartTheme.js";
import { topsisCell } from "../../../../../components/analyticalGraphs/components/heatmapColors.js";
import AnalysisChartHeading from "../../../../../components/analyticalGraphs/components/AnalysisChartHeading.jsx";

const format = (value) => String(Number(value.toFixed(3)));

// Each segment is a contribution in Borda points, on the same total-points scale.
export default function BordaCriterionPoints({ descriptor }) {
  const [view, setView] = useState("matrix");
  const { rows, columns, values } = descriptor.data;
  const colors = new Map([...columns].sort((a, b) => a.key.localeCompare(b.key))
    .map((column, i) => [column.key, chartColor(i)]));
  const maximum = descriptor.totalMax;
  const label = (i, j) => `${rows[i].label}, ${columns[j].label}: ${format(values[i][j])} points`;
  return <Stack spacing={1.5} sx={{ minWidth: 0, color: "text.primary" }}>
    <AnalysisChartHeading title={descriptor.title}
      description={view === "matrix"
        ? "Compare points earned on each criterion. Higher values mean a better position on that criterion."
        : "Compare total points across alternatives. Each colored segment shows a criterion’s share of the total."}
      info={{ ...(view === "matrix" ? {
        label: "Position points scale",
        colors: [topsisCell(1, 1, rows.length).background, topsisCell(rows.length, 1, rows.length).background],
        minimum: "1", maximum: String(rows.length),
      } : { minimum: "0", maximum: format(maximum) }),
      details: "Tied positions share their points. Differences in raw evaluations do not change points unless the order changes." }} />
    <ToggleButtonGroup exclusive size="small" color="secondary" value={view} aria-label="Criterion points representation"
      onChange={(_, next) => next && setView(next)} sx={{ alignSelf: "flex-start", flexWrap: "wrap" }}>
      <ToggleButton value="matrix">Matrix</ToggleButton><ToggleButton value="bars">Stacked bars</ToggleButton>
    </ToggleButtonGroup>
    {view === "matrix" ? <Box role="region" aria-label="Criterion points matrix, scroll for more" tabIndex={0}
      sx={{ overflowX: "auto", maxWidth: "100%" }}>
      <Box component="table" sx={{ borderCollapse: "separate", borderSpacing: 0.5, width: "100%", minWidth: 190 + columns.length * 90,
        color: "text.primary", "& th": { textAlign: "left", overflowWrap: "anywhere", p: 0.5 },
        "& thead th:not(:first-child)": { textAlign: "center" },
        "& td": { textAlign: "center", p: 0.25, fontVariantNumeric: "tabular-nums" } }}>
        <thead><tr><th scope="col">Rank · Alternative</th>{columns.map((c) => <th key={c.key} scope="col">{c.label}</th>)}<th scope="col">Total</th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.key}><th scope="row">{r.rank} · {r.label}</th>
          {columns.map((c, j) => {
            const cell = topsisCell(values[i][j], 1, rows.length);
            return <td key={c.key}><Tooltip title={label(i, j)}><Box component="span" tabIndex={0} aria-label={label(i, j)}
              sx={{ display: "block", p: 1, borderRadius: 1, bgcolor: cell.background, color: cell.foreground, fontWeight: 700 }}>
              {format(values[i][j])}
            </Box></Tooltip></td>;
          })}
          <td title={`Total: ${r.total}`}><strong>{format(r.total)}</strong></td></tr>)}</tbody>
      </Box>
    </Box> : <Stack spacing={1.5}>
      <Stack direction="row" gap={1.5} useFlexGap flexWrap="wrap" aria-label="Criterion legend">
        {columns.map((c) => <Stack key={c.key} direction="row" alignItems="center" gap={0.5}>
          <Box sx={{ width: 12, height: 12, borderRadius: 0.5, bgcolor: colors.get(c.key) }} />
          <Typography variant="caption">{c.label}</Typography>
        </Stack>)}
      </Stack>
      {rows.map((r, i) => <Stack key={r.key} spacing={0.5}>
        <Typography variant="body2">{r.rank} · {r.label} · {format(r.total)} points</Typography>
        <Box sx={{ height: 22, display: "flex", bgcolor: "action.hover", borderRadius: 1, overflow: "hidden" }}>
          {columns.map((c, j) => <Tooltip key={c.key} title={label(i, j)}><Box component="span" tabIndex={0} role="img"
            aria-label={label(i, j)}
            sx={{ width: `${values[i][j] / maximum * 100}%`, bgcolor: colors.get(c.key), minWidth: 0 }} /></Tooltip>)}
        </Box>
      </Stack>)}
    </Stack>}
  </Stack>;
}
