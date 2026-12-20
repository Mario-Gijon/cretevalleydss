import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { Box, FormControl, InputLabel, MenuItem, Select, Stack, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { buildRelationshipView } from "../logic/alternativeRelationshipViews.js";
import { hasAlternativeRelationshipsVisualization } from "../logic/hasAlternativeRelationshipsVisualization.js";
import { RelationshipProximityMap, TriangularRelationshipMatrix } from "./RelationshipViews.jsx";

const cardSx = { border: "1px solid rgba(83,198,214,0.16)", bgcolor: "rgba(8,18,29,0.88)", borderRadius: 3, p: { xs: 1.5, sm: 2 }, minWidth: 0 };
const phaseLabel = (phase) => phase === 0 ? "Initial" : `Round ${phase}`;

function ExecutionRelationships({ execution, representation, selectedId, onSelect }) {
  const phaseLabelId = useId();
  const descriptor = execution.genericAnalysis?.visualizations?.find((entry) => entry.type === "alternativeRelationships");
  const sourcePhases = descriptor?.phases;
  const phases = useMemo(() => (Array.isArray(sourcePhases) ? sourcePhases : [])
    .map((phase) => ({ phase, view: buildRelationshipView(phase, execution) })).filter((entry) => entry.view),
  [sourcePhases, execution]);
  const [selectedPhase, setSelectedPhase] = useState(phases.at(-1)?.phase.phase);
  useEffect(() => {
    if (!phases.some(({ phase }) => phase.phase === selectedPhase)) setSelectedPhase(phases.at(-1)?.phase.phase);
  }, [phases, selectedPhase]);
  const selected = phases.find(({ phase }) => phase.phase === selectedPhase);
  const unavailable = execution.genericAnalysis?.facts?.alternativeRelationships?.unavailablePhases || [];
  return <Stack spacing={1.2} data-testid="alternative-relationships-execution">
    {phases.length > 1 ? <FormControl size="small" sx={{ width: { xs: "100%", sm: 220 } }}>
      <InputLabel id={phaseLabelId}>Phase</InputLabel>
      <Select labelId={phaseLabelId} label="Phase" value={selectedPhase ?? ""} onChange={(event) => setSelectedPhase(event.target.value)}>
        {phases.map(({ phase }) => <MenuItem key={phase.phase} value={phase.phase}>{phaseLabel(phase.phase)}</MenuItem>)}
      </Select>
    </FormControl> : selected && <Typography variant="subtitle2" color="text.secondary">{phaseLabel(selectedPhase)}</Typography>}
    {selected && (representation === "matrix" ? <>
      <Typography variant="body2" color="text.secondary">Each pair appears once. Values show separation relative to the observed score range for this execution. Where available, Δ is the absolute score distance. These values do not measure profile similarity. Relative values cannot be compared across executions.</Typography>
      {selected.view.matrix.allScoresEqual && <Typography variant="caption" color="text.secondary">All relative separations are zero in this phase.</Typography>}
      {selected.view.matrix.hasMissingPairs && <Typography variant="caption" color="text.secondary">Unavailable pairs are shown with a dash.</Typography>}
      <TriangularRelationshipMatrix matrix={selected.view.matrix} map={selected.view.map} />
    </> : selected.view.map ? <RelationshipProximityMap key={`${execution.key}:${selectedPhase}`} map={selected.view.map} colorIds={execution.alternativeColorIds} selectedId={selectedId} onSelect={onSelect} />
      : <Typography role="status" variant="body2" color="text.secondary">The proximity map is unavailable for this phase or model. The triangular matrix remains available.</Typography>)}
    {unavailable.length > 0 && <Typography variant="caption" color="text.secondary">
      {unavailable.map((entry) => `${phaseLabel(entry.phase)} is unavailable (${String(entry.reason).replaceAll("_", " ")}).`).join(" ")}
    </Typography>}
  </Stack>;
}

export default function AlternativeRelationshipsVisualization({ executions = [] }) {
  const [representation, setRepresentation] = useState("matrix");
  const [selectedId, setSelectedId] = useState(null);
  const onSelect = useCallback((key, initialize = false) => {
    setSelectedId((previous) => initialize ? previous ?? key : key);
  }, []);
  const visible = executions.filter((execution) => hasAlternativeRelationshipsVisualization([execution]));
  if (!visible.length) return null;
  return <Box sx={cardSx} data-testid="alternative-relationships-section">
    <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" gap={1} sx={{ mb: 1.2 }}>
      <Typography variant="h6" component="h2" fontWeight={900}>Alternative relationships</Typography>
      <ToggleButtonGroup exclusive size="small" color="secondary" value={representation} aria-label="Alternative relationship representation"
        onChange={(_, value) => value && setRepresentation(value)}>
        <ToggleButton value="matrix">Triangular Matrix</ToggleButton><ToggleButton value="map">Proximity Map</ToggleButton>
      </ToggleButtonGroup>
    </Stack>
    <Stack spacing={1.5}>{visible.map((execution) => <Box key={execution.key} sx={{ minWidth: 0 }}>
      {visible.length > 1 && <Typography variant="subtitle1" sx={{ color: execution.color || "text.primary", fontWeight: 800, mb: 1 }}>
        {execution.displayLabel || execution.name || "Execution"}
      </Typography>}
      <ExecutionRelationships execution={execution} representation={representation} selectedId={selectedId} onSelect={onSelect} />
    </Box>)}</Stack>
  </Box>;
}
