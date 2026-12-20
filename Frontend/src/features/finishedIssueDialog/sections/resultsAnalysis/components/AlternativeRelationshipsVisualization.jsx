import { useId, useMemo, useState } from "react";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import { Box, Button, ClickAwayListener, IconButton, Tooltip, FormControl, InputLabel, MenuItem, Select, Stack, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { buildRelationshipViews, relationshipLeaders, relationshipNeighbors } from "../logic/alternativeRelationshipViews.js";
import { hasAlternativeRelationshipsVisualization } from "../logic/hasAlternativeRelationshipsVisualization.js";
import { resultsChartCardSx } from "../resultsChart.styles.js";
import { TriangularRelationshipMatrix } from "./RelationshipViews.jsx";
import BarAnalyticalGraph from "../../../../../components/analyticalGraphs/components/BarAnalyticalGraph.jsx";

const phaseLabel = (phase) => phase === 0 ? "Initial" : `Round ${phase}`;
const rgb = (n, detail) => {
  const start = [83, 198, 214], end = [20, 55, 66];
  const ratio = detail ? n : n * 0.55;
  return start.map((v, i) => Math.round(v + (end[i] - v) * Math.max(0, Math.min(1, ratio))));
};
const blue = (n, detail) => `rgb(${rgb(n, detail).join(",")})`;
const ink = (n, detail) => {
  const [r, g, b] = rgb(n, detail).map((v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000" : "#fff";
};
const shown = (n) => n > 0 && n < 0.000005 ? "<0.00001" : String(Number(n.toFixed(5)));
const pairMap = (map) => new Map(map.pairs.flatMap((p) => [
  [JSON.stringify([p.left, p.right]), p], [JSON.stringify([p.right, p.left]), p],
]));

function Matrix({ map, scale, detail }) {
  const [rowPage, setRowPage] = useState(0);
  const [colPage, setColPage] = useState(0);
  const pairs = useMemo(() => pairMap(map), [map]);
  const size = 10, pages = Math.ceil(map.alternatives.length / size);
  const rows = map.alternatives.slice(rowPage * size, (rowPage + 1) * size);
  const cols = map.alternatives.slice(colPage * size, (colPage + 1) * size);
  const pager = (label, page, setPage) => pages > 1 && <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
    <Typography variant="caption">{label} {page + 1} of {pages}</Typography>
    <Button size="small" disabled={!page} onClick={() => setPage(page - 1)}>Previous</Button>
    <Button size="small" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next</Button>
  </Stack>;
  return <Stack spacing={1}>
    {pager("Rows", rowPage, setRowPage)}{pager("Columns", colPage, setColPage)}
    <Box tabIndex={0} role="region" aria-label="Distance matrix, scroll for more" sx={{ overflow: "auto", maxWidth: "100%" }}>
      <Box component="table" aria-label="Distances between alternatives" sx={{ borderCollapse: "separate", borderSpacing: 0.5, width: "100%", tableLayout: "fixed", minWidth: 120 + cols.length * 100,
        "& th": { overflowWrap: "anywhere", textAlign: "left", p: 0.5 },
        "& thead th:not(:first-child)": { textAlign: "center" }, "& td": { textAlign: "center", p: 0.25 } }}>

        <thead><tr><th scope="col">Alternative</th>{cols.map((c) => <th key={c.key} scope="col">{c.label}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.key}><th scope="row">{r.label}</th>{cols.map((c) => {
          const distance = r.key === c.key ? 0 : pairs.get(JSON.stringify([r.key, c.key]))?.absolute;
          const n = distance / scale;
          const label = distance == null ? "Unavailable" : `${r.label} / ${c.label}: ${distance}`;
          return <td key={c.key}><Box component="span" tabIndex={0} title={distance == null ? label : `${r.label} / ${c.label}: ${shown(distance)}`} aria-label={distance == null ? label : `${r.label} / ${c.label}: ${shown(distance)}`}
            sx={{ display: "block", p: 0.75, borderRadius: 1, bgcolor: distance == null ? "action.disabledBackground" : blue(n, detail),
              color: distance == null ? "text.primary" : ink(n, detail), overflowWrap: "anywhere" }}>{distance == null ? "—" : shown(distance)}</Box></td>;
        })}</tr>)}</tbody>
      </Box>
    </Box>
  </Stack>;
}

function Bars({ map, anchor, setAnchor, scale }) {
  const id = useId();
  const byKey = new Map(map.alternatives.map((a) => [a.key, a]));
  const leaders = relationshipLeaders(map);
  const selected = byKey.has(anchor) ? anchor : leaders[0].key;
  const neighbors = relationshipNeighbors(map, selected);
  const [neighbor, setNeighbor] = useState(null);
  const picked = neighbors.find((p) => p.other === neighbor);
  const values = neighbors.map((p) => p.absolute);
  const visualization = {
    orientation: "horizontal", formatValue: shown, xAxis: { label: "Distance" }, yAxis: { label: "Alternative" },
    valueAxis: { min: 0, max: scale },
    data: { categories: neighbors.map((p) => byKey.get(p.other).label), series: [{ label: "Distance", values }] },
  };
  return <Stack spacing={1.5}>
    {leaders.length > 1 && <Typography variant="body2">The top score or rank is tied. The default alternative is chosen by ID.</Typography>}
    <FormControl size="small" fullWidth><InputLabel id={`${id}-anchor`}>Alternative</InputLabel>
      <Select labelId={`${id}-anchor`} label="Alternative" value={selected} onChange={(e) => setAnchor(e.target.value)}>
        {map.alternatives.map((a) => <MenuItem key={a.key} value={a.key}>{a.label}</MenuItem>)}
      </Select></FormControl>
    <FormControl size="small" fullWidth><InputLabel id={`${id}-neighbor`}>Explore a pair</InputLabel>
      <Select labelId={`${id}-neighbor`} label="Explore a pair" value={picked?.other || ""} onChange={(e) => setNeighbor(e.target.value)}>
        <MenuItem value="" disabled>Select a neighbor</MenuItem>
        {neighbors.map((p) => <MenuItem key={p.other} value={p.other}>{byKey.get(p.other).label}</MenuItem>)}
      </Select></FormControl>
    <Typography role="status" variant="body2">{picked ? `${byKey.get(picked.other).label} · ${shown(picked.absolute)}` : ""}</Typography>
    <Box sx={{ height: Math.max(220, neighbors.length * 36 + 70), width: "100%", minWidth: 0 }}>
      <BarAnalyticalGraph visualization={visualization} />
    </Box>

  </Stack>;
}

function ExecutionRelationships({ phases: sourcePhases, phase, setPhase, representation, anchor, setAnchor, scale, detail }) {
  const id = useId();
  const phases = sourcePhases.filter((entry) => entry.view);
  const selected = phases.find((p) => p.phase.phase === phase) || phases.at(-1);
  if (!selected) return null;
  const map = selected.view.map;
  return <Stack spacing={1.25}>
    {phases.length > 1 ? <FormControl size="small" sx={{ width: { xs: "100%", sm: 220 } }}><InputLabel id={`${id}-phase`}>Phase</InputLabel>
      <Select labelId={`${id}-phase`} label="Phase" value={selected.phase.phase} onChange={(e) => setPhase(e.target.value)}>
        {phases.map((p) => <MenuItem key={p.phase.phase} value={p.phase.phase}>{phaseLabel(p.phase.phase)}</MenuItem>)}
      </Select></FormControl> : null}
    {!map && <>
      <Typography role="status" variant="body2">Recorded relationships are shown for this result.</Typography>
      <Typography variant="body2" color="text.secondary">
        Lighter means closer. Darker means farther.
        {selected.view.matrix.allScoresEqual && " All distances are zero in this phase."}
        {selected.view.matrix.hasMissingPairs && " Unavailable pairs are shown with a dash."}
      </Typography>
      <TriangularRelationshipMatrix matrix={selected.view.matrix} map={null} colorForDistance={(value) => ({ background: blue(value, true), foreground: ink(value, true) })} formatValue={shown} />
    </>}
    {map?.rangeZero && <Typography variant="body2">All scores in this result are equal.</Typography>}
    {map && (representation === "matrix" ? <Matrix key={selected.phase.phase} map={map} scale={scale} detail={detail} /> :
      <Bars map={map} anchor={anchor} setAnchor={setAnchor} scale={scale} />)}
  </Stack>;
}

export default function AlternativeRelationshipsVisualization({ executions = [] }) {
  const [representation, setRepresentation] = useState("matrix");
  const [anchor, setAnchor] = useState(null);
  const [detail, setDetail] = useState(true);
  const [infoOpen, setInfoOpen] = useState(false);
  const [selectedPhases, setSelectedPhases] = useState({});
  const visible = useMemo(() => executions.filter((e) => hasAlternativeRelationshipsVisualization([e]))
    .map((execution) => ({ execution, phases: buildRelationshipViews(execution) })), [executions]);
  const maps = visible.flatMap(({ phases }) => phases.map(({ view }) => view?.map).filter(Boolean));
  const maxGap = maps.reduce((largest, map) => map.pairs.reduce((gap, p) => Math.max(gap, p.absolute), largest), 0);
  const effectiveDetail = detail && maxGap > 0;
  const scale = effectiveDetail ? maxGap : 1;
  const first = visible.find(({ phases }) => phases.some(({ view }) => view?.map));
  const firstMap = first?.phases.find(({ phase }) => phase.phase === selectedPhases[first.execution.key])?.view?.map
    || first?.phases.filter(({ view }) => view?.map).at(-1)?.view?.map;
  const defaultAnchor = firstMap ? relationshipLeaders(firstMap)[0]?.key : null;
  if (!visible.length) return null;
  return <Box sx={resultsChartCardSx} data-testid="alternative-relationships-section">
    <Stack spacing={1.5}>
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" gap={1}>
        <Typography variant="h6" component="h2">Alternative Relationships</Typography>
        {maps.length > 0 && representation === "matrix" && <ClickAwayListener onClickAway={() => setInfoOpen(false)}><Box sx={{ alignSelf: "flex-start", display: "inline-flex" }}
          onKeyDown={(event) => { if (event.key === "Escape" && infoOpen) { event.stopPropagation(); setInfoOpen(false); } }}>
          <Tooltip open={infoOpen} onOpen={() => setInfoOpen(true)} onClose={() => setInfoOpen(false)} title={<Box>
          <Box sx={{ width: 140, height: 8, borderRadius: 1, background: `linear-gradient(to right, ${blue(0, effectiveDetail)}, ${blue(1, effectiveDetail)})` }} />
          <Typography variant="caption">Min {shown(0)} · Max {shown(scale)}</Typography>
        </Box>} describeChild enterTouchDelay={0} leaveTouchDelay={4000}>
          <IconButton size="small" aria-label="Distance color scale" onClick={() => setInfoOpen(true)}><InfoOutlinedIcon fontSize="small" /></IconButton>
        </Tooltip></Box></ClickAwayListener>}
      </Stack>
      <Typography variant="body2">{representation === "matrix"
          ? "Explore how close or distant the results of the alternatives are. Lighter cells indicate closer results."
          : "Explore how close or distant the results of the alternatives are. Shorter bars indicate results closer to the selected alternative."}</Typography>
      {maps.length > 0 && <>
        <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" alignItems={{ md: "center" }} gap={1} flexWrap="wrap">
        <ToggleButtonGroup exclusive size="small" color="secondary" value={representation} aria-label="Alternative relationship representation"
          onChange={(_, value) => value && setRepresentation(value)} sx={{ flexWrap: "wrap" }}>
          <ToggleButton value="matrix">Distance Matrix</ToggleButton><ToggleButton value="bars">Distance Bars</ToggleButton>
        </ToggleButtonGroup>
        <ToggleButtonGroup exclusive size="small" color="secondary" value={effectiveDetail ? "detail" : "full"} aria-label="Distance scale"
          onChange={(_, value) => value && setDetail(value === "detail")}>
          <ToggleButton value="detail" disabled={maxGap === 0}>Detail Scale</ToggleButton><ToggleButton value="full">Full Scale</ToggleButton>
        </ToggleButtonGroup>
        </Stack>
      </>}
      {visible.map(({ execution, phases }, index) => <Box key={execution.key} sx={{ minWidth: 0, pt: index === 0 && maps.length > 0 ? 1 : 0 }}>
        {visible.length > 1 && <Typography variant="subtitle1" fontWeight={700}>{execution.displayLabel || execution.name || "Execution"}</Typography>}
        <ExecutionRelationships phases={phases} phase={selectedPhases[execution.key]} setPhase={(phase) => {
          setSelectedPhases((previous) => ({ ...previous, [execution.key]: phase })); setAnchor(null);
        }} representation={representation} scale={scale} detail={effectiveDetail} anchor={anchor ?? defaultAnchor} setAnchor={setAnchor} />
      </Box>)}
    </Stack>
  </Box>;
}
