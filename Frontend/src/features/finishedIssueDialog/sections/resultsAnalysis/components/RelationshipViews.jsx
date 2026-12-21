import { useState } from "react";
import { Box, Button, Stack, Typography } from "@mui/material";
import { AnalyticalMatrixTable, MatrixValue } from "../../../../../components/analyticalGraphs/components/AnalyticalMatrixTable.jsx";
import { finishedIssueScrollbarSx } from "../resultsAnalysis.styles.js";

const tableSx = {
  "& th": { textAlign: "left", overflowWrap: "anywhere", fontWeight: 700, p: 0.75 },
  "& thead th:not(:first-child)": { textAlign: "center" },
  "& td": { textAlign: "center", p: 0.5, verticalAlign: "middle" },
};
const pageSize = 12;
export const formatDistance = (value) => value > 0 && value < 0.0005 ? "<0.001" : String(Number(value.toFixed(3)));

export function relationshipColor(value, scale, detail) {
  const start = [83, 198, 214], end = [20, 55, 66];
  const ratio = Math.max(0, Math.min(1, (value / scale) * (detail ? 1 : 0.55)));
  const rgb = start.map((v, i) => Math.round(v + (end[i] - v) * ratio));
  const [r, g, b] = rgb.map((v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return { background: `rgb(${rgb.join(",")})`, foreground: 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000" : "#fff" };
}

// rows: ordered {key, label} alternatives; values[i][j]: validated symmetric
// separation in the same units as scale, or null. The presentation never derives scores.
export function RelationshipDistanceMatrix({ rows, columns = rows, values, scale, detail, distanceLabel }) {
  const [rowPage, setRowPage] = useState(0);
  const [colPage, setColPage] = useState(0);
  const rowPages = Math.ceil(rows.length / pageSize), colPages = Math.ceil(columns.length / pageSize);
  const rp = Math.min(rowPage, rowPages - 1), cp = Math.min(colPage, colPages - 1);
  const rowSlice = rows.slice(rp * pageSize, (rp + 1) * pageSize);
  const colSlice = columns.slice(cp * pageSize, (cp + 1) * pageSize);
  const pager = (label, page, last, setPage) => <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
    <Typography variant="caption">{label} {page + 1} of {last + 1}</Typography>
    <Button size="small" aria-label={`Previous ${label.toLowerCase()}`} disabled={!page} onClick={() => setPage(page - 1)}>Previous</Button>
    <Button size="small" aria-label={`Next ${label.toLowerCase()}`} disabled={page >= last} onClick={() => setPage(page + 1)}>Next</Button>
  </Stack>;
  return <Stack spacing={1}>
    {rowPages > 1 && pager("Rows", rp, rowPages - 1, setRowPage)}
    {colPages > 1 && pager("Columns", cp, colPages - 1, setColPage)}
    <Box tabIndex={0} role="region" aria-label="Distance matrix, scroll for more" sx={{ ...finishedIssueScrollbarSx, overflowX: "auto", maxWidth: "100%" }}>
      <AnalyticalMatrixTable rows={rowSlice} columns={colSlice} label="Alternative relationships distance matrix"
        sx={{ ...tableSx, minWidth: Math.max(340, 160 + colSlice.length * 104) }}
        renderCell={({ row, column, i, j }) => {
          const value = values[rp * pageSize + i]?.[cp * pageSize + j];
          const valid = Number.isFinite(value);
          const colors = valid ? relationshipColor(value, scale, detail) : null;
          const description = valid ? `${distanceLabel}: ${formatDistance(value)}` : "Comparison unavailable";
          return <MatrixValue description={`${row.label}, ${column.label}. ${description}`}
            sx={{ p: 0.7, overflowWrap: "anywhere", fontVariantNumeric: "tabular-nums",
              bgcolor: colors?.background || "action.disabledBackground", color: colors?.foreground || "text.primary" }}>
            {valid ? formatDistance(value) : "—"}
          </MatrixValue>;
        }} />
    </Box>
  </Stack>;
}
