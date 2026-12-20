import { Box, Tooltip, Typography } from "@mui/material";
import { finishedIssueScrollbarSx } from "../resultsAnalysis.styles.js";

const tableSx = {
  width: "100%", borderCollapse: "separate", borderSpacing: 0.5, tableLayout: "fixed",
  "& th": { textAlign: "left", overflowWrap: "anywhere", fontWeight: 700, p: 0.75 },
  "& thead th:not(:first-child)": { textAlign: "center" },
  "& td": { textAlign: "center", p: 0.5, verticalAlign: "middle" },
};
const shown = (n) => n > 0 && n < 0.000005 ? "<0.00001" : String(Number(n.toFixed(5)));

export function TriangularRelationshipMatrix({ matrix, map, colorForDistance, formatValue = shown }) {
  const { rows, values } = matrix.data;
  const absolute = new Map((map?.pairs || []).map((pair) => [JSON.stringify([pair.left, pair.right]), pair.absolute]));
  return <Box sx={{ ...finishedIssueScrollbarSx, overflowX: "auto", maxWidth: "100%" }}>
    <Box component="table" aria-label="Triangular alternative relationships matrix" sx={{ ...tableSx, minWidth: Math.max(340, 160 + (rows.length - 1) * 104) }}>
      <thead><tr><th scope="col">Alternative</th>{rows.slice(0, -1).map((row) => <th scope="col" key={row.key}>{row.label}</th>)}</tr></thead>
      <tbody>{rows.slice(1).map((row, index) => {
        const i = index + 1;
        return <tr key={row.key}><th scope="row">{row.label}</th>
          {rows.slice(0, i).map((column, j) => {
            const relative = values[i][j];
            const distance = absolute.get(JSON.stringify([column.key, row.key]));
            const colors = Number.isFinite(relative) ? colorForDistance?.(relative) : null;
            const description = Number.isFinite(relative) ? `Distance: ${formatValue(relative)}` : "Comparison unavailable";
            return <td key={column.key}><Tooltip title={description}><Box component="span" tabIndex={0} aria-label={`${row.label}, ${column.label}. ${description}`}
              sx={{ display: "block", borderRadius: 1, p: 0.7, overflowWrap: "anywhere", fontVariantNumeric: "tabular-nums",
                bgcolor: colors?.background || (Number.isFinite(relative) ? `rgba(35, 122, 145, ${0.35 + relative * 0.55})` : "action.disabledBackground"), color: colors?.foreground || "#fff" }}>
              {Number.isFinite(relative) ? formatValue(relative) : "—"}
              {distance != null && <Typography component="span" variant="caption" sx={{ display: "block", color: "inherit" }}>Δ {shown(distance)}</Typography>}
            </Box></Tooltip></td>;
          })}
          {i < rows.length - 1 && <td colSpan={rows.length - 1 - i} aria-hidden="true" />}
        </tr>;
      })}</tbody>
    </Box>
  </Box>;
}
