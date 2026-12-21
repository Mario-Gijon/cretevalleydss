import { useId, useMemo, useState } from "react";
import { visuallyHidden } from "@mui/utils";
import { Box, FormControl, InputLabel, MenuItem, Select, Stack, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import ResultsChartCard from "./ResultsChartCard.jsx";
import { buildRelationshipViews, relationshipLeaders, relationshipNeighbors } from "../logic/alternativeRelationshipViews.js";
import { hasAlternativeRelationshipsVisualization } from "../logic/hasAlternativeRelationshipsVisualization.js";
import { formatDistance, relationshipColor, RelationshipDistanceMatrix } from "./RelationshipViews.jsx";
import BarAnalyticalGraph from "../../../../../components/analyticalGraphs/components/BarAnalyticalGraph.jsx";

const phaseLabel = (phase) => phase === 0 ? "Initial" : `Round ${phase}`;
function Bars({ map, anchor, setAnchor, scale }) {
  const id = useId();
  const byKey = new Map(map.alternatives.map((a) => [a.key, a]));
  const leaders = relationshipLeaders(map);
  const selected = byKey.has(anchor) ? anchor : leaders[0].key;
  const neighbors = relationshipNeighbors(map, selected);
  const values = neighbors.map((p) => p.absolute);
  const visualization = {
    orientation: "horizontal", hideLegend: true, formatValue: formatDistance, xAxis: { label: "Distance" }, yAxis: { label: "Alternative" },
    valueAxis: { min: 0, max: scale },
    data: { categories: neighbors.map((p) => byKey.get(p.other).label), series: [{ label: "Distance", values }] },
  };
  return <Stack spacing={1.5}>
    {leaders.length > 1 && <Typography variant="body2">The top score or rank is tied. The default alternative is chosen by ID.</Typography>}
    <FormControl size="small" fullWidth><InputLabel id={`${id}-anchor`}>Alternative</InputLabel>
      <Select labelId={`${id}-anchor`} label="Alternative" value={selected} onChange={(e) => setAnchor(e.target.value)}>
        {map.alternatives.map((a) => <MenuItem key={a.key} value={a.key}>{a.label}</MenuItem>)}
      </Select></FormControl>
    <Box component="ul" aria-label="Distances from the selected alternative" sx={visuallyHidden}>
      {neighbors.map((pair) => <li key={pair.other}>{byKey.get(pair.other).label}: {formatDistance(pair.absolute)}</li>)}
    </Box>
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
    {!map && selected.view.matrix.allScoresEqual && <Typography role="status" variant="body2">All displayed distances are zero.</Typography>}
    {!map && selected.view.matrix.hasMissingPairs && <Typography role="status" variant="body2">Unavailable pairs are shown with a dash.</Typography>}
    {map?.rangeZero && <Typography variant="body2">All scores in this result are equal.</Typography>}
    {map && representation === "bars"
      ? <Bars map={map} anchor={anchor} setAnchor={setAnchor} scale={scale} />
      : <RelationshipDistanceMatrix key={selected.phase.phase}
        {...(selected.view.absoluteMatrix || selected.view.matrix.data)}
        scale={map ? scale : 1} detail={map ? detail : true}
        distanceLabel={map ? "Score distance" : "Relative distance"} />}
  </Stack>;
}

export default function AlternativeRelationshipsVisualization({ executions = [], detailScale = null }) {
  const [representation, setRepresentation] = useState("matrix");
  const [anchor, setAnchor] = useState(null);
  const [detail, setDetail] = useState(true);
  const [selectedPhases, setSelectedPhases] = useState({});
  const visible = useMemo(() => executions.filter((e) => hasAlternativeRelationshipsVisualization([e]))
    .map((execution) => ({ execution, phases: buildRelationshipViews(execution) })), [executions]);
  const maps = visible.flatMap(({ phases }) => phases.map(({ view }) => view?.map).filter(Boolean));
  const maxGap = detailScale ?? maps.reduce((largest, map) => map.pairs.reduce((gap, p) => Math.max(gap, p.absolute), largest), 0);
  const effectiveDetail = detail && maxGap > 0;
  const scale = effectiveDetail ? maxGap : 1;
  const first = visible.find(({ phases }) => phases.some(({ view }) => view?.map));
  const firstMap = first?.phases.find(({ phase }) => phase.phase === selectedPhases[first.execution.key])?.view?.map
    || first?.phases.filter(({ view }) => view?.map).at(-1)?.view?.map;
  const defaultAnchor = firstMap ? relationshipLeaders(firstMap)[0]?.key : null;
  const hasRelative = visible.some(({ phases }) => phases.some(({ view }) => view && !view.map));
  if (!visible.length) return null;
  const description = representation === "bars"
    ? "Compare each score with the selected alternative. Shorter bars indicate closer results."
    : maps.length
      ? "Compare distances between alternative scores. Lighter cells indicate closer results."
      : "Compare the relative distances between alternative scores within this execution. Lighter cells indicate closer results.";
  const showAbsoluteColors = maps.length > 0 && representation === "matrix";
  const showColors = showAbsoluteColors || hasRelative;
  const details = [
    maps.length > 0 && "Absolute distances are differences between recorded scores. Detail Scale zooms in on the visible distances; Full Scale uses the full score-distance range.",
    hasRelative && "Relative distances are measured against the spread of scores within each execution, on a separate 0–1 scale. Do not compare colors across different units or execution-specific ranges.",
    "Distance between scores does not measure similarity across individual criteria.",
  ].filter(Boolean).join(" ");
  return <ResultsChartCard data-testid="alternative-relationships-section" title="Alternative Relationships"
    description={description} info={{
      label: showColors ? "Distance color scale" : "About Alternative Relationships",
      ...(showColors ? {
        colors: [relationshipColor(0, 1, showAbsoluteColors ? effectiveDetail : true).background,
          relationshipColor(1, 1, showAbsoluteColors ? effectiveDetail : true).background],
        minimum: "0", maximum: formatDistance(showAbsoluteColors ? scale : 1),
      } : {}),
      details,
    }}>
    <Stack spacing={1.5}>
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
  </ResultsChartCard>;
}
