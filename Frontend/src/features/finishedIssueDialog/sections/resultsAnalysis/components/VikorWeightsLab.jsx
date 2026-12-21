import { useEffect, useMemo, useState } from "react";
import { Alert, Box, Button, FormControl, InputLabel, MenuItem, Select, Slider, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import RestartAltRoundedIcon from "@mui/icons-material/RestartAltRounded";
import { vikorStrategyClient } from "../../../../../services/experimentalLab.service.js";
import { canonicalVikorWeights, vikorCriterionWeights } from "../logic/vikorWeightExperiment.js";
import VikorScenarioPreview from "./VikorScenarioPreview.jsx";

const parse = (s) => typeof s === "string" && s.trim() !== "" && Number.isFinite(Number(s))
  && Number(s) >= 0 && Number(s) <= 1 ? Number(s) : null;

function WeightEditor({ lab, contract, local, issueId, refreshPayload, showSnackbarAlert }) {
  const [mode, setMode] = useState("single");
  const [index, setIndex] = useState(() => Math.max(0, lab.weights.findIndex((_, i) =>
    lab.weights.some((w, j) => i !== j && w > 0))));
  const [single, setSingle] = useState(String(lab.weights[index]));
  const [values, setValues] = useState(lab.weights.map(String));
  const [v, setV] = useState(String(lab.v));
  const [saving, setSaving] = useState(false);
  const criterionNames = useMemo(() => new Map((contract.criteria || []).map((c) => [c.id, c.name])), [contract]);
  const name = (id, i) => criterionNames.get(id) || `Criterion ${i + 1}`;
  const selected = parse(single), strategy = parse(v);
  const parsed = values.map(parse);
  const sum = parsed.every((w) => w !== null) ? parsed.reduce((a, b) => a + b, 0) : null;
  const weights = mode === "single" ? vikorCriterionWeights(lab.weights, index, selected)
    : canonicalVikorWeights(parsed);
  const reset = () => {
    setV(String(lab.v)); setSingle(String(lab.weights[index])); setValues(lab.weights.map(String));
  };
  return <VikorScenarioPreview issueId={issueId} attemptId={contract.attemptId} contract={contract}
    weightLab={lab} weights={weights} v={strategy} valid={!!weights && strategy !== null} local={local}
    refreshPayload={refreshPayload} showSnackbarAlert={showSnackbarAlert} onSavingChange={setSaving}>
    {(sliderProps) => <Stack component="section" aria-label="Inputs" spacing={1.5}
      sx={{ borderTop: "1px solid", borderColor: "divider", pt: 2, minWidth: 0 }}>
      <Typography variant="h6" component="h3">Inputs</Typography>
      <Typography variant="body2" color="text.secondary">Adjust criterion importance and the balance between overall and individual shortfalls. The official execution stays unchanged.</Typography>
      {lab.grid?.status !== "ready" && <Typography variant="caption" color="text.secondary">
        {lab.grid?.status === "legacy" ? "This older execution has no precomputed grid."
          : "The precomputed grid is unavailable. Changes will be confirmed after editing."}
      </Typography>}
      {lab.weights.length > 1 && <ToggleButtonGroup exclusive size="small" color="experimentalLab" value={mode}
        onChange={(_, next) => { if (next) setMode(next); }} disabled={saving} aria-label="Weight editing mode">
        <ToggleButton value="single">One criterion</ToggleButton><ToggleButton value="full">Full vector</ToggleButton>
      </ToggleButtonGroup>}
      {mode === "single" && lab.weights.length > 1 ? <>
        <FormControl color="experimentalLab" size="small" fullWidth>
          <InputLabel id="vikor-weight-criterion">Criterion</InputLabel>
          <Select labelId="vikor-weight-criterion" label="Criterion" value={index} disabled={saving}
            onChange={(e) => { const i = Number(e.target.value); setIndex(i); setSingle(String(lab.weights[i])); }}>
            {lab.criterionIds.map((id, i) => <MenuItem key={id} value={i}
              disabled={!lab.weights.some((w, j) => i !== j && w > 0)}>{name(id, i)}</MenuItem>)}
          </Select>
        </FormControl>
        <TextField color="experimentalLab" size="small" label="Criterion weight" type="number" value={single} disabled={saving}
          inputProps={{ min: 0, max: 1, step: "any" }} onChange={(e) => setSingle(e.target.value)} />
        <Slider color="experimentalLab" aria-label="Adjust criterion weight" min={0} max={1} step={.01}
          value={selected ?? lab.weights[index]} disabled={saving} onChange={(_, n) => setSingle(String(n))} {...sliderProps} />
        <Typography variant="caption" color="text.secondary">Other weights retain their relative proportions.</Typography>
      </> : mode === "full" && <Stack spacing={1}>
        <Typography variant="body2" color="text.secondary">Edit each weight directly. The full vector must sum to 1.</Typography>
        {lab.criterionIds.map((id, i) => <Box key={id} sx={{ display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "minmax(120px, 1fr) minmax(100px, 2fr)" }, alignItems: "center", gap: 1 }}>
          <TextField color="experimentalLab" size="small" type="number"
            label={name(id, i)} value={values[i]} disabled={saving} inputProps={{ min: 0, max: 1, step: "any" }}
            onChange={(e) => setValues((old) => old.map((v, j) => j === i ? e.target.value : v))} />
          <Slider color="experimentalLab" aria-label={`${name(id, i)} weight`} min={0} max={1} step={.01}
            value={parsed[i] ?? 0} disabled={saving} onChange={(_, n) =>
              setValues((old) => old.map((v, j) => j === i ? String(n) : v))} {...sliderProps} />
        </Box>)}
        <Typography variant="caption" color="text.secondary">Total {sum === null ? "—" : String(sum)}</Typography>
      </Stack>}
      <TextField color="experimentalLab" size="small" label="Strategy coefficient (v)" type="number" value={v} disabled={saving}
        inputProps={{ min: 0, max: 1, step: "any" }} onChange={(e) => setV(e.target.value)} />
      <Slider color="experimentalLab" aria-label="Adjust strategy coefficient" min={0} max={1} step={.01}
        value={strategy ?? lab.v} disabled={saving} onChange={(_, n) => setV(String(n))} {...sliderProps} />
      <Button color="experimentalLab" variant="outlined" startIcon={<RestartAltRoundedIcon />} onClick={reset} disabled={saving}>Reset to official inputs</Button>
      {(!weights || strategy === null) && <Alert severity="warning">Enter a valid strategy and normalized weight vector.</Alert>}
    </Stack>}
  </VikorScenarioPreview>;
}

export default function VikorWeightsLab({ issueId, contract, local, refreshPayload, showSnackbarAlert }) {
  const [state, setState] = useState({ status: "loading" });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setState({ status: "loading" });
    vikorStrategyClient.readWeights(issueId, controller.signal).then((response) => {
      if (!active) return;
      const lab = response?.data;
      if (!response?.success || lab?.base?.executionAttemptId !== contract.attemptId || lab.v !== contract.v
        || !Array.isArray(lab.criterionIds) || !Array.isArray(lab.alternativeIds)
        || !canonicalVikorWeights(lab.weights) || lab.criterionIds.length !== lab.weights.length
        || new Set(lab.criterionIds).size !== lab.weights.length) {
        setState({ status: "error", message: response?.message || "The weight experiment is unavailable for this snapshot." }); return;
      }
      setState({ status: "ready", lab });
    }).catch(() => { if (active) setState({ status: "error" }); });
    return () => { active = false; controller.abort(); };
  }, [issueId, contract, revision]);
  if (state.status === "loading") return <Typography color="text.secondary">Loading the official inputs…</Typography>;
  if (state.status !== "ready") return <Alert severity="warning" action={<Button onClick={() => setRevision((n) => n + 1)}>Retry</Button>}>
    {state.message || "The weight experiment could not be loaded."}</Alert>;
  return <WeightEditor key={state.lab.base.snapshotHash} lab={state.lab} contract={contract} local={local}
    issueId={issueId} refreshPayload={refreshPayload} showSnackbarAlert={showSnackbarAlert} />;
}
