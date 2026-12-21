import { useState } from "react";
import { Box, Button, Stack, Tooltip, Typography } from "@mui/material";
import { finishedIssueScrollbarSx } from "../resultsAnalysis.styles.js";

const tableSx = {
  width: "100%", borderCollapse: "separate", borderSpacing: 0.5, tableLayout: "fixed",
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
export function TriangularRelationshipMatrix({ rows, values, scale, detail, distanceLabel }) {
  const [rowPage, setRowPage] = useState(0);
  const [colPage, setColPage] = useState(0);
  const pages = Math.ceil((rows.length - 1) / pageSize);
  const rp = Math.min(rowPage, pages - 1), cp = Math.min(colPage, rp);
  const columns = rows.slice(cp * pageSize, Math.min(rows.length - 1, (cp + 1) * pageSize));
  const pager = (label, page, last, setPage) => <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
    <Typography variant="caption">{label} {page + 1} of {last + 1}</Typography>
    <Button size="small" aria-label={`Previous ${label.toLowerCase()}`} disabled={!page} onClick={() => setPage(page - 1)}>Previous</Button>
    <Button size="small" aria-label={`Next ${label.toLowerCase()}`} disabled={page >= last} onClick={() => setPage(page + 1)}>Next</Button>
  </Stack>;
  return <Stack spacing={1}>
    {pages > 1 && <>{pager("Rows", rp, pages - 1, (next) => {
      setRowPage(next);
      setColPage(next);
    })}{pager("Columns", cp, rp, setColPage)}</>}
    <Box tabIndex={0} role="region" aria-label="Distance matrix, scroll for more" sx={{ ...finishedIssueScrollbarSx, overflowX: "auto", maxWidth: "100%" }}>
      <Box component="table" aria-label="Triangular alternative relationships matrix" sx={{ ...tableSx, minWidth: Math.max(340, 160 + columns.length * 104) }}>
        <thead><tr><th scope="col">Alternative</th>{columns.map((column) => <th scope="col" key={column.key}>{column.label}</th>)}</tr></thead>
        <tbody>{rows.slice(rp * pageSize + 1, (rp + 1) * pageSize + 1).map((row, index) => {
          const i = rp * pageSize + 1 + index;
          return <tr key={row.key}><th scope="row">{row.label}</th>
            {columns.map((column, offset) => {
              const j = cp * pageSize + offset;
              if (j >= i) return <td key={column.key} aria-hidden="true" />;
              const value = values[i][j];
              const valid = Number.isFinite(value);
              const colors = valid ? relationshipColor(value, scale, detail) : null;
              const description = valid ? `${distanceLabel}: ${formatDistance(value)}` : "Comparison unavailable";
              return <td key={column.key}><Tooltip title={description}><Box component="span" tabIndex={0}
                aria-label={`${row.label}, ${column.label}. ${description}`}
                sx={{ display: "block", borderRadius: 1, p: 0.7, overflowWrap: "anywhere", fontVariantNumeric: "tabular-nums",
                  bgcolor: colors?.background || "action.disabledBackground", color: colors?.foreground || "text.primary" }}>
                {valid ? formatDistance(value) : "—"}
              </Box></Tooltip></td>;
            })}
          </tr>;
        })}</tbody>
      </Box>
    </Box>
  </Stack>;
}
