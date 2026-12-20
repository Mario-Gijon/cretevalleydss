import { useEffect, useId, useMemo, useState } from "react";
import { Box, FormControl, InputLabel, MenuItem, Select, Stack, Tooltip, Typography } from "@mui/material";
import { buildAlternativeStyles } from "../logic/alternativeIdColor.js";
import { relationshipNeighbors } from "../logic/alternativeRelationshipViews.js";
import { finishedIssueScrollbarSx } from "../resultsAnalysis.styles.js";

const tableSx = {
  width: "100%", borderCollapse: "separate", borderSpacing: 0.5, tableLayout: "fixed",
  "& th": { textAlign: "left", overflowWrap: "anywhere", fontWeight: 700, p: 0.75 },
  "& td": { textAlign: "center", p: 0.5, verticalAlign: "middle" },
};
const shown = (n) => Number(n.toPrecision(5)).toString();
const pairDescription = (relative, absolute) => `Relative separation: ${relative}${absolute == null ? "" : ` · Absolute score distance: ${absolute}`}`;

export function TriangularRelationshipMatrix({ matrix, map }) {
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
            const description = Number.isFinite(relative) ? pairDescription(relative, distance) : "Comparison unavailable";
            return <td key={column.key}><Tooltip title={description}><Box component="span" tabIndex={0} aria-label={`${row.label}, ${column.label}. ${description}`}
              sx={{ display: "block", borderRadius: 1, p: 0.7, overflowWrap: "anywhere", fontVariantNumeric: "tabular-nums",
                bgcolor: Number.isFinite(relative) ? `rgba(35, 122, 145, ${0.35 + relative * 0.55})` : "action.disabledBackground", color: "#fff" }}>
              {Number.isFinite(relative) ? shown(relative) : "—"}
              {distance != null && <Typography component="span" variant="caption" sx={{ display: "block", color: "inherit" }}>Δ {shown(distance)}</Typography>}
            </Box></Tooltip></td>;
          })}
          {i < rows.length - 1 && <td colSpan={rows.length - 1 - i} aria-hidden="true" />}
        </tr>;
      })}</tbody>
    </Box>
  </Box>;
}

const xFor = (score) => 38 + score * 684;
const pointGroups = (alternatives) => {
  const groups = new Map();
  alternatives.forEach((alternative) => {
    const group = groups.get(alternative.score) || [];
    group.push(alternative);
    groups.set(alternative.score, group);
  });
  return [...groups].sort(([a], [b]) => a - b).map(([score, entries]) => ({
    score, entries, x: xFor(score), y: 170,
  }));
};

export function RelationshipProximityMap({ map, colorIds, selectedId, onSelect }) {
  const id = useId();
  const [other, setOther] = useState(null);
  useEffect(() => { if (!selectedId) onSelect(map.alternatives[0].key, true); }, [map, selectedId, onSelect]);
  const byKey = new Map(map.alternatives.map((entry) => [entry.key, entry]));
  const styles = buildAlternativeStyles([...(colorIds || []), ...map.alternatives.map((entry) => entry.id)]);
  const anchor = byKey.has(selectedId) ? selectedId : map.alternatives[0].key;
  const neighbors = relationshipNeighbors(map, anchor);
  const nearest = neighbors.slice(0, 3);
  const comparison = neighbors.find((pair) => other?.anchor === anchor && pair.other === other.key) || neighbors[0];
  const groups = useMemo(() => pointGroups(map.alternatives), [map]);
  const groupFor = (key) => groups.find((group) => group.entries.some((entry) => entry.key === key));
  const selectAnchor = (key) => { onSelect(key); setOther(null); };
  const selectOther = (key) => setOther({ anchor, key });
  const arcPairs = comparison && !nearest.some((pair) => pair.other === comparison.other) ? [...nearest, comparison] : nearest;
  return <Stack spacing={1.5}>
    <Typography variant="body2" color="text.secondary">Positions show final TOPSIS C on a fixed 0–1 scale. Arcs are decorative. They do not measure profile similarity. Equal scores share a position. Relative separations use each execution’s observed range and cannot be compared across executions.</Typography>
    <Box sx={{ ...finishedIssueScrollbarSx, overflowX: "auto", border: "1px solid", borderColor: "divider", borderRadius: 2, bgcolor: "rgba(4,13,23,.5)" }}>
      <svg viewBox="0 0 760 270" role="group" aria-label="TOPSIS score proximity map" style={{ display: "block", width: "100%", minWidth: 480 }}>
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => <g key={tick}>
          <line x1={xFor(tick)} x2={xFor(tick)} y1="24" y2="226" stroke="rgba(255,255,255,.13)" strokeDasharray="4 5" />
          <text x={xFor(tick)} y="246" textAnchor="middle" fill="currentColor" fontSize="13">{tick}</text>
        </g>)}
        <line x1="38" x2="722" y1="226" y2="226" stroke="rgba(255,255,255,.45)" />
        {arcPairs.map((pair) => {
          const a = groupFor(anchor), b = groupFor(pair.other);
          const height = Math.min(115, 32 + Math.abs(a.x - b.x) * .22);
          return <path key={pair.other} d={a.x === b.x
            ? `M ${a.x} ${a.y} C ${a.x - 20} ${a.y - 35}, ${a.x + 20} ${a.y - 35}, ${b.x} ${b.y}`
            : `M ${a.x} ${a.y} Q ${(a.x + b.x) / 2} ${Math.min(a.y, b.y) - height}, ${b.x} ${b.y}`}
            fill="none" stroke={pair.other === comparison?.other ? "#ffbd69" : "#53c6d6"} strokeWidth={pair.other === comparison?.other ? 3 : 1.8}
            strokeDasharray={pair.other === comparison?.other ? undefined : "5 4"} opacity=".85" />;
        })}
        {groups.map((group) => {
          const active = group.entries.some((entry) => entry.key === anchor);
          const style = styles.get(active ? byKey.get(anchor).id : group.entries[0].id);
          const marker = style?.marker || "circle";
          const shape = marker === "rect" ? "M -7 -7 H 7 V 7 H -7 Z"
            : marker === "triangle" ? "M 0 -9 L 9 7 H -9 Z"
            : marker === "rectRot" ? "M 0 -9 L 9 0 L 0 9 L -9 0 Z"
            : marker === "star" ? "M 0 -9 L 3 -3 L 9 -3 L 4 2 L 6 9 L 0 5 L -6 9 L -4 2 L -9 -3 L -3 -3 Z"
            : "M -7 -7 L 7 7 M 7 -7 L -7 7";
          const label = `${group.entries.map((entry) => entry.label).join(", ")} · C ${group.score}`;
          return <g key={group.score} role="button" tabIndex={0} aria-label={label} aria-pressed={active}
            onClick={() => selectAnchor(active ? anchor : group.entries[0].key)}
            onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectAnchor(active ? anchor : group.entries[0].key); } }}
            style={{ cursor: "pointer", outlineOffset: 3 }}>
            <title>{label}</title>
            {marker === "circle" ? <circle cx={group.x} cy={group.y} r={active ? 9 : 6} fill={style?.color || "#53c6d6"} stroke={active ? "#ffffff" : "#08121d"} strokeWidth={active ? 3 : 2} />
              : <path d={shape} transform={`translate(${group.x} ${group.y})`} fill={marker === "crossRot" ? "none" : style?.color}
                stroke={active ? "#ffffff" : style?.color} strokeWidth={active ? 3 : 2} />}
            {group.entries.length > 1 && <text x={group.x} y={group.y - 13} textAnchor="middle" fill="currentColor" fontSize="12">×{group.entries.length}</text>}
          </g>;
        })}
        <text x="380" y="265" textAnchor="middle" fill="currentColor" fontSize="12">Relative closeness (C)</text>
      </svg>
    </Box>
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
      <FormControl size="small" sx={{ flex: 1, minWidth: 0 }}>
        <InputLabel id={`${id}-anchor`}>Selected alternative</InputLabel>
        <Select labelId={`${id}-anchor`} label="Selected alternative" value={anchor} onChange={(event) => selectAnchor(event.target.value)}>
          {map.alternatives.map((entry) => <MenuItem key={entry.key} value={entry.key}>{entry.label} · {entry.score}</MenuItem>)}
        </Select>
      </FormControl>
      <FormControl size="small" sx={{ flex: 1, minWidth: 0 }}>
        <InputLabel id={`${id}-other`}>Compare with</InputLabel>
        <Select labelId={`${id}-other`} label="Compare with" value={comparison?.other || ""} onChange={(event) => selectOther(event.target.value)}>
          {neighbors.map((pair) => <MenuItem key={pair.other} value={pair.other}>{byKey.get(pair.other).label}</MenuItem>)}
        </Select>
      </FormControl>
    </Stack>
    {comparison && <Box role="status" sx={{ p: 1.2, borderLeft: "3px solid", borderColor: "secondary.main", bgcolor: "action.hover" }}>
      <Typography fontWeight={700}>{byKey.get(anchor).label} / {byKey.get(comparison.other).label}</Typography>
      <Typography variant="body2">Absolute score distance {comparison.absolute} · Relative separation {comparison.relative}</Typography>
    </Box>}
    <Box>
      <Typography variant="subtitle2">Nearest alternatives</Typography>
      <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
        {nearest.map((pair) => <li key={pair.other}>
          <Box component="button" type="button" onClick={() => selectOther(pair.other)} aria-pressed={comparison?.other === pair.other}
            sx={{ color: "text.primary", bgcolor: "transparent", border: 0, cursor: "pointer", textAlign: "left", py: 0.5, textDecoration: "underline" }}>
            {byKey.get(pair.other).label} · Δ {pair.absolute} · relative {pair.relative}
          </Box>
        </li>)}
      </Box>
    </Box>
    <Typography variant="caption" color="text.secondary">All alternatives, including tied scores, are available in the selectors.</Typography>
  </Stack>;
}
