import { useId, useMemo, useState } from "react";
import { Box, Button, FormControl, InputLabel, MenuItem, Select, Stack, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { buildRelationshipViews, relationshipLeaders, relationshipNeighbors } from "../logic/alternativeRelationshipViews.js";
import { hasAlternativeRelationshipsVisualization } from "../logic/hasAlternativeRelationshipsVisualization.js";
import { resultsChartCardSx } from "../resultsChart.styles.js";
import { TriangularRelationshipMatrix } from "./RelationshipViews.jsx";

const views = [["matrix", "Distance Matrix"], ["network", "Relationship Network"], ["bars", "Distance Bars"], ["bubble", "Bubble Matrix"]];
const phaseLabel = (phase) => phase === 0 ? "Initial" : `Round ${phase}`;
const display = (n) => Number(n.toPrecision(5)).toString();
const rgb = (n) => [232, 243, 255].map((v, i) => Math.round(v + ([8, 54, 108][i] - v) * n));
const blue = (n) => `rgb(${rgb(n).join(",")})`;
const ink = (n) => {
  const [r, g, b] = rgb(n).map((v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000" : "#fff";
};
const exact = (pair) => `Absolute distance Δ ${pair.absolute}; relative distance ${pair.relative}`;
const pairMap = (map) => new Map(map.pairs.flatMap((p) => [
  [JSON.stringify([p.left, p.right]), p], [JSON.stringify([p.right, p.left]), p],
]));
const zero = { absolute: 0, relative: 0 };

function Legend({ scaleMax, detail }) {
  return <Stack spacing={0.5}>
    <Typography variant="caption">Absolute score distance Δ = |Cₐ − Cᵦ| · {detail ? "Shared detail scale" : "Full scale"}</Typography>
    <Box sx={{ height: 12, borderRadius: 1, background: `linear-gradient(to right, ${blue(0)}, ${blue(1)})`, border: "1px solid #879aaf" }} />
    <Stack direction="row" justifyContent="space-between"><Typography variant="caption">0 · Close</Typography><Typography variant="caption">{scaleMax} · Far</Typography></Stack>
    <Typography variant="caption">Relative distances use each execution’s observed score range. They cannot be compared across executions and do not measure multicriteria profile similarity.</Typography>
  </Stack>;
}

function Matrix({ map, bubble = false, scaleMax }) {
  const [rowPage, setRowPage] = useState(0);
  const [colPage, setColPage] = useState(0);
  const pairs = useMemo(() => pairMap(map), [map]);
  const count = map.alternatives.length, size = 10, pages = Math.ceil(count / size);
  const rows = bubble ? map.alternatives : map.alternatives.slice(rowPage * size, (rowPage + 1) * size);
  const cols = bubble ? map.alternatives : map.alternatives.slice(colPage * size, (colPage + 1) * size);
  const pager = (label, page, setPage) => pages > 1 && <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
    <Typography variant="caption">{label} {page + 1} of {pages}</Typography>
    <Button size="small" disabled={!page} onClick={() => setPage(page - 1)}>Previous</Button>
    <Button size="small" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next</Button>
  </Stack>;
  return <Stack spacing={1}>
    {!bubble && <>{pager("Rows", rowPage, setRowPage)}{pager("Columns", colPage, setColPage)}</>}
    <Box tabIndex={0} role="region" aria-label={bubble ? "Bubble matrix, scroll for more" : "Distance matrix, scroll for more"} sx={{ overflow: "auto", maxWidth: "100%" }}>
      <Box component="table" sx={{ borderCollapse: "separate", borderSpacing: 0.5, width: "100%", tableLayout: "fixed", minWidth: 120 + cols.length * (bubble ? 42 : 100),
        "& th": { overflowWrap: "anywhere", textAlign: "left", p: 0.5 }, "& td": { textAlign: "center", p: 0.25 } }}>
        <caption>{bubble ? "Bubble area represents absolute distance. Zero has no bubble." : "Absolute and relative distances"}</caption>
        <thead><tr><th scope="col">Alternative</th>{cols.map((c, i) => <th key={c.key} scope="col">{bubble ? colPage * size + i + 1 : c.label}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.key}><th scope="row">{bubble ? `${i + 1}. ` : ""}{r.label}</th>
          {cols.map((c) => {
            const p = r.key === c.key ? zero : pairs.get(JSON.stringify([r.key, c.key]));
            const label = p ? `${r.label} / ${c.label}. ${exact(p)}` : "Unavailable";
            return <td key={c.key}><Box component="span" tabIndex={0} title={label} aria-label={label}
              sx={bubble ? { display: "grid", placeItems: "center", minHeight: 36 } : { display: "block", p: 0.6, borderRadius: 1, bgcolor: p ? blue(Math.min(1, p.absolute / scaleMax)) : "action.disabledBackground", color: p ? ink(Math.min(1, p.absolute / scaleMax)) : "text.primary", overflowWrap: "anywhere" }}>
              {bubble ? (p?.absolute > 0 ? <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r={14 * Math.sqrt(Math.min(1, p.absolute / scaleMax))} fill={blue(Math.min(1, p.absolute / scaleMax))} stroke="#718aa5" /></svg> : "0") :
                p ? <><Typography component="span" variant="body2" sx={{ color: "inherit", display: "block" }}>Δ {display(p.absolute)}</Typography><Typography component="span" variant="caption" sx={{ color: "inherit" }}>Rel {display(p.relative)}</Typography></> : "—"}
            </Box></td>;
          })}
        </tr>)}</tbody>
      </Box>
    </Box>
  </Stack>;
}

function Anchored({ map, representation, anchor, setAnchor, other, setOther, scaleMax }) {
  const id = useId();
  const byKey = new Map(map.alternatives.map((a) => [a.key, a]));
  const leaders = relationshipLeaders(map);
  const winner = leaders[0];
  const selected = byKey.has(anchor) ? anchor : winner.key;
  const neighbors = relationshipNeighbors(map, selected);
  const chosen = neighbors.find((p) => p.other === other) || neighbors[0];
  const nearest = neighbors.slice(0, 3);
  const edges = chosen && !nearest.some((p) => p.other === chosen.other) ? [...nearest, chosen] : nearest;
  const position = (i) => [170 + 120 * Math.cos(2 * Math.PI * i / map.alternatives.length - Math.PI / 2), 170 + 120 * Math.sin(2 * Math.PI * i / map.alternatives.length - Math.PI / 2)];
  const positions = new Map(map.alternatives.map((a, i) => [a.key, position(i)]));
  const tied = leaders;
  return <Stack spacing={1.5}>
    {tied.length > 1 && <Typography variant="body2">The top score or rank is tied. The default anchor is chosen deterministically by ID.</Typography>}
    <FormControl size="small" fullWidth><InputLabel id={`${id}-anchor`}>Anchor</InputLabel>
      <Select labelId={`${id}-anchor`} label="Anchor" value={selected} onChange={(e) => { setAnchor(e.target.value); setOther(null); }}>
        {map.alternatives.map((a) => <MenuItem key={a.key} value={a.key}>{a.label}</MenuItem>)}
      </Select></FormControl>
    {representation === "network" ? <>
      <Typography variant="caption">Node positions organize the network only. Edge color shows absolute distance.</Typography>
      <svg viewBox="0 0 340 340" role="img" aria-label="Circular relationship network" style={{ width: "100%", maxWidth: 420, alignSelf: "center" }}>
        {edges.map((p) => { const [x1, y1] = positions.get(selected), [x2, y2] = positions.get(p.other);
          return <line key={p.other} x1={x1} y1={y1} x2={x2} y2={y2} stroke={blue(Math.min(1, p.absolute / scaleMax))} strokeWidth={2 + 3 * Math.min(1, p.absolute / scaleMax)} strokeLinecap="round"><title>{exact(p)}</title></line>; })}
        {map.alternatives.map((a, i) => { const [x, y] = positions.get(a.key); return <g key={a.key}><title>{a.label}</title><circle cx={x} cy={y} r={13} fill={a.key === selected ? "#2474c8" : "#e4effa"} stroke="#6386ac" strokeWidth="2" /><text x={x} y={y + 4} textAnchor="middle" fill={a.key === selected ? "#fff" : "#10283e"} fontSize="12">{i + 1}</text></g>; })}
      </svg>
      <Typography variant="caption">{map.alternatives.map((a, i) => `${i + 1}. ${a.label}`).join(" · ")}</Typography>
    </> : <Stack spacing={0.75}>
      <Typography variant="caption">Bars start at 0 and use the common absolute scale, 0–{scaleMax}.</Typography>
      {neighbors.map((p) => <Box key={p.other}>
        <Typography variant="body2">{byKey.get(p.other).label} · Δ {display(p.absolute)} · Rel {display(p.relative)}</Typography>
        <Box title={exact(p)} aria-label={exact(p)} sx={{ height: 12, bgcolor: "action.hover", borderLeft: "1px solid", borderRight: "1px solid", borderColor: "divider" }}>
          <Box sx={{ width: `${Math.min(1, p.absolute / scaleMax) * 100}%`, height: "100%", bgcolor: blue(Math.min(1, p.absolute / scaleMax)), border: p.absolute ? "1px solid #718aa5" : 0 }} />
        </Box>
      </Box>)}
    </Stack>}
    {representation === "network" && <>
      <FormControl size="small" fullWidth><InputLabel id={`${id}-pair`}>Compare with</InputLabel>
        <Select labelId={`${id}-pair`} label="Compare with" value={chosen?.other || ""} onChange={(e) => setOther(e.target.value)}>
          {neighbors.map((p) => <MenuItem key={p.other} value={p.other}>{byKey.get(p.other).label}</MenuItem>)}
        </Select></FormControl>
      <Typography variant="subtitle2">Nearest alternatives</Typography>
      {nearest.map((p) => <Button key={p.other} size="small" aria-pressed={chosen?.other === p.other} onClick={() => setOther(p.other)}>
        {byKey.get(p.other).label} · Δ {display(p.absolute)} · Rel {display(p.relative)}</Button>)}
      {chosen && <Typography role="status" variant="body2">{byKey.get(selected).label} / {byKey.get(chosen.other).label} · {exact(chosen)}</Typography>}
    </>}
  </Stack>;
}

function ExecutionRelationships({ phases: sourcePhases, phase, setPhase, representation, anchor, setAnchor, other, setOther, scaleMax }) {
  const id = useId();
  const phases = sourcePhases.filter((entry) => entry.view);
  const selected = phases.find((p) => p.phase.phase === phase) || phases.at(-1);
  if (!selected) return null;
  const map = selected.view.map;
  return <Stack spacing={1.25}>
    {phases.length > 1 ? <FormControl size="small" sx={{ width: { xs: "100%", sm: 220 } }}><InputLabel id={`${id}-phase`}>Phase</InputLabel>
      <Select labelId={`${id}-phase`} label="Phase" value={selected.phase.phase} onChange={(e) => setPhase(e.target.value)}>
        {phases.map((p) => <MenuItem key={p.phase.phase} value={p.phase.phase}>{phaseLabel(p.phase.phase)}</MenuItem>)}
      </Select></FormControl> : <Typography variant="subtitle2">{phaseLabel(selected.phase.phase)}</Typography>}
    {!map ? <Typography role="status" variant="body2">Verified absolute TOPSIS distances are unavailable for this phase or model. The recorded relative relationships are shown below.</Typography> :
      selected.view.map.rangeDegenerate ? <Typography variant="body2">The observed range is below the normalization tolerance. Relative distances are zero.</Typography> :
      selected.view.map.rangeZero ? <Typography variant="body2">All scores in this execution are equal. Relative distances are zero.</Typography> : null}
    {!map && <Typography variant="body2" color="text.secondary">
      Relative separation is relative to the observed score range for this execution. Values cannot be compared across executions.
      {selected.view.matrix.allScoresEqual && " All relative separations are zero in this phase."}
      {selected.view.matrix.hasMissingPairs && " Unavailable pairs are shown with a dash."}
    </Typography>}
    {!map && <TriangularRelationshipMatrix matrix={selected.view.matrix} map={null} />}
    {map && (representation === "matrix" || representation === "bubble" ? <Matrix key={selected.phase.phase} map={map} scaleMax={scaleMax} bubble={representation === "bubble"} /> :
      <Anchored map={map} scaleMax={scaleMax} representation={representation} anchor={anchor} setAnchor={setAnchor} other={other} setOther={setOther} />)}
  </Stack>;
}

export default function AlternativeRelationshipsVisualization({ executions = [] }) {
  const [representation, setRepresentation] = useState("matrix");
  const [anchor, setAnchor] = useState(null);
  const [other, setOther] = useState(null);
  const [detail, setDetail] = useState(false);
  const [selectedPhases, setSelectedPhases] = useState({});
  const visible = useMemo(() => executions.filter((e) => hasAlternativeRelationshipsVisualization([e]))
    .map((execution) => ({ execution, phases: buildRelationshipViews(execution) })), [executions]);
  const verified = visible.filter(({ phases }) => phases.some(({ view }) => view?.map))
    .map(({ execution, phases }) => ({ execution, maps: phases.map(({ view }) => view?.map).filter(Boolean) }));
  const max = Math.max(0, ...verified.flatMap(({ maps }) => maps.map((map) => map.alternatives.length)));
  const maxGap = verified.reduce((largest, { maps }) => maps.reduce((value, map) =>
    map.pairs.reduce((gap, pair) => Math.max(gap, pair.absolute), value), largest), 0);
  const scaleMax = detail && maxGap > 0 ? maxGap : 1;
  const first = visible.find(({ phases }) => phases.some(({ view }) => view?.map));
  const firstPhase = first?.phases.find(({ phase }) => phase.phase === selectedPhases[first.execution.key])?.view?.map
    || first?.phases.filter(({ view }) => view?.map).at(-1)?.view?.map;
  const winner = firstPhase ? relationshipLeaders(firstPhase)[0] : null;
  const defaultAnchor = winner?.key ?? null;
  const available = views.filter(([key]) => (key !== "network" || max <= 10) && (key !== "bubble" || max <= 20));
  const active = available.some(([key]) => key === representation) ? representation : "matrix";
  if (!visible.length) return null;
  return <Box sx={resultsChartCardSx} data-testid="alternative-relationships-section">
    <Stack spacing={1.5}>
      <Typography variant="h6" component="h2">Alternative Relationships</Typography>
      {verified.length > 0 && <ToggleButtonGroup exclusive size="small" color="secondary" value={active} aria-label="Alternative relationship representation"
        onChange={(_, value) => value && setRepresentation(value)} sx={{ flexWrap: "wrap", gap: 0.5, "& .MuiToggleButton-root": { border: "1px solid", borderColor: "divider", borderRadius: "8px !important" } }}>
        {available.map(([key, label]) => <ToggleButton key={key} value={key}>{label}</ToggleButton>)}
      </ToggleButtonGroup>}
      {max > 10 && <Typography variant="caption">Network is hidden above 10 alternatives to keep edges readable. {max > 20 && "Bubble Matrix is hidden above 20 to keep cells distinguishable."}</Typography>}
      {verified.length > 0 && <>
        <ToggleButtonGroup exclusive size="small" color="secondary" value={detail && maxGap > 0 ? "detail" : "full"}
          aria-label="Absolute distance scale" onChange={(_, value) => value && setDetail(value === "detail")} sx={{ flexWrap: "wrap" }}>
          <ToggleButton value="full">Full scale (0–1)</ToggleButton>
          <ToggleButton value="detail" disabled={maxGap === 0}>Detail scale (shared)</ToggleButton>
        </ToggleButtonGroup>
        <Legend scaleMax={scaleMax} detail={detail && maxGap > 0} />
        {detail && maxGap > 0 && <Typography variant="caption">The detail scale runs from 0 to {maxGap}, the largest absolute gap across all available phases of the selected executions. Full scale remains available.</Typography>}
      </>}
      {visible.map(({ execution, phases }) => <Box key={execution.key} sx={{ minWidth: 0 }}>
        {visible.length > 1 && <Typography variant="subtitle1" fontWeight={700}>{execution.displayLabel || execution.name || "Execution"}</Typography>}
        <ExecutionRelationships phases={phases} phase={selectedPhases[execution.key]} setPhase={(phase) => {
          setSelectedPhases((previous) => ({ ...previous, [execution.key]: phase })); setAnchor(null); setOther(null);
        }} representation={active} scaleMax={scaleMax} anchor={anchor ?? defaultAnchor} setAnchor={setAnchor} other={other} setOther={setOther} />
      </Box>)}
    </Stack>
  </Box>;
}
