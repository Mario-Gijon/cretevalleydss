import { Box } from "@mui/material";

const label = (value) => typeof value === "object" && value !== null ? value.label || value.key || "—" : String(value ?? "—");
const valueText = (value) => value === null || value === undefined ? "—" : String(value);
const detailsText = (details) => Object.entries(details || {})
  .filter(([, value]) => ["number", "string", "boolean"].includes(typeof value))
  .map(([key, value]) => `${key}: ${value}`).join(", ");
const tableSx = { borderCollapse: "collapse", width: "100%", "& th, & td": {
  textAlign: "left", verticalAlign: "top", p: 0.75, borderBottom: "1px solid",
  borderColor: "divider", overflowWrap: "anywhere",
} };

// Canvas charts and hover tooltips also have a keyboard-readable data view.
export default function GraphDataTable({ visualization, accessible = false, analysis = false }) {
  const data = visualization?.data;
  if (!data) return null;
  let headings = [];
  let rows = [];
  if (accessible && Array.isArray(data.items)) {
    headings = ["Item", "Value"];
    rows = data.items.map((item) => [label(item.label || item.key), valueText(item.value)]);
  } else if (accessible && Array.isArray(data.axes) && Array.isArray(data.series)) {
    headings = ["Axis", ...data.series.map((series) => label(series.label || series.key))];
    rows = data.axes.map((axis, i) => [label(axis), ...data.series.map((series) => valueText(series.values?.[i]))]);
  } else if (Array.isArray(data.rows) && Array.isArray(data.columns) && Array.isArray(data.values)) {
    headings = ["Row", "Column", "Value", "Details"];
    rows = data.rows.flatMap((row, i) => data.columns.map((column, j) => [
      label(row), label(column), valueText(data.values[i]?.[j]), detailsText(data.details?.[i]?.[j]),
    ]));
  } else if (Array.isArray(data.categories) && Array.isArray(data.series)) {
    headings = ["Category", ...data.series.map((series) => label(series.label || series.key))];
    rows = data.categories.map((category, i) => [label(category), ...data.series.map((series) => valueText(series.values?.[i]))]);
  } else if (Array.isArray(data.x) && Array.isArray(data.series)) {
    headings = ["Position", ...data.series.map((series) => label(series.label || series.key))];
    rows = data.x.map((x, i) => [label(x), ...data.series.map((series) => valueText(series.values?.[i]))]);
  } else if (Array.isArray(data.series) && data.series.some((series) => Array.isArray(series.points))) {
    headings = ["Series", "Point", "X", "Y", "Details"];
    rows = data.series.flatMap((series) => (series.points || []).map((point) => [
      label(series.label || series.key), label(point.label || point.id), valueText(point.x), valueText(point.y), detailsText(point.details),
    ]));
  }
  if (!rows.length) return null;
  const table = <Box sx={{ overflowX: "auto", maxWidth: "100%" }}>
    <Box component="table" sx={tableSx} aria-label={visualization.title || "Chart data"}>
      <thead><tr>{headings.map((heading) => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
      <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => j === 0
        ? <th key={j} scope="row">{cell}</th> : <td key={j}>{cell}</td>)}</tr>)}</tbody>
    </Box>
  </Box>;
  if (accessible) return <Box className="chart-data-table" sx={{
    position: "absolute", width: "1px", height: "1px", p: 0, m: -1, overflow: "hidden",
    clipPath: "inset(50%)", whiteSpace: "nowrap",
    ...(!analysis && { ".chart-data-focus:focus-within &": { position: "static", width: "100%", height: "auto", m: 0, overflow: "visible", clipPath: "none", whiteSpace: "normal" } }),
  }}>{table}</Box>;
  return <Box component="details" sx={{ mt: 0.75, "& summary": { cursor: "pointer", color: "secondary.light" } }}>
    <summary>View chart data</summary>
    {table}
  </Box>;
}
