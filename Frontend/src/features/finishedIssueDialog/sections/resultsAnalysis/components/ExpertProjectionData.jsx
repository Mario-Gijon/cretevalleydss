import { Box, Typography } from "@mui/material";
import { buildProjectedExpertDistances } from "../logic/buildProjectedExpertDistances.js";

// A keyboard-accessible alternative to overlapping canvas markers and tooltips.
export default function ExpertProjectionData({ projections }) {
  const available = (projections || []).map((projection) => ({
    projection, rows: buildProjectedExpertDistances(projection),
  })).filter(({ rows }) => rows.length);
  if (!available.length) return <Typography variant="body2" color="text.secondary">
    Comparable expert distances are unavailable for this projection.
  </Typography>;
  return <Box component="details" sx={{ mt: 1, "& summary": { cursor: "pointer", color: "secondary.light" } }}>
    <summary>Projection distances and closest experts</summary>
    {available.map(({ projection, rows }) => <Box key={projection.key} sx={{ mt: 1 }}>
      {available.length > 1 && <Typography fontWeight={700}>{projection.displayLabel}</Typography>}
      <Box sx={{ overflowX: "auto" }}>
        <Box component="table" sx={{ width: "100%", borderCollapse: "collapse", "& th, & td": { textAlign: "left", p: 0.75, borderBottom: "1px solid", borderColor: "divider", overflowWrap: "anywhere" } }}>
          <thead><tr><th>Expert</th><th>Map X</th><th>Map Y</th><th>Projected distance</th><th>Closest</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={`${row.identity}-${row.originalIndex}`}>
            <th scope="row">{row.label || row.identity || "Expert"}</th>
            <td>{row.x.toPrecision(8)}</td><td>{row.y.toPrecision(8)}</td>
            <td>{row.distance.toPrecision(8)}</td><td>{row.closest ? "Yes" : "—"}</td>
          </tr>)}</tbody>
        </Box>
      </Box>
    </Box>)}
  </Box>;
}
