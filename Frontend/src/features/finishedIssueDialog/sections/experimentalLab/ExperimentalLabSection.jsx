import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Button, CircularProgress, FormControl, InputLabel, MenuItem, Select, Slider, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { useAuthContext } from "../../../../context/auth/auth.context";
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import RestartAltRoundedIcon from "@mui/icons-material/RestartAltRounded";
import SaveOutlinedIcon from "@mui/icons-material/SaveOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import FinalResultRanking from "../dashboard/components/FinalResultRanking.jsx";
import { experimentalLabClient } from "../../../../services/experimentalLab.service.js";
import { createIssueScenario } from "../../../../services/issue.service.js";
import { useFinishedIssueDialogContext } from "../../context/finishedIssueDialog.context";
import { previewCriterionWeights, readSensitivityContract, validSensitivityEntry } from "../resultsAnalysis/logic/sensitivityWeights.js";
import { parseLabWeight, parseLabWeights } from "./labWeights.js";

const tableSx = { borderCollapse: "collapse", width: "100%", tableLayout: "fixed",
  "& th, & td": { textAlign: "left", p: 0.75, borderBottom: "1px solid", borderColor: "divider", overflowWrap: "anywhere" } };
function newRequestId() {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  if (typeof globalThis.crypto?.getRandomValues !== "function") return null;
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function LabEditor({ issue, data, refreshPayload, showSnackbarAlert, onViewBase, onReload }) {
  const { value: account } = useAuthContext();
  const contract = useMemo(() => readSensitivityContract(data, {
    criteria: data.criterionNames, alternatives: data.alternativeNames,
  }), [data]);
  const [mode, setMode] = useState("single");
  const [index, setIndex] = useState(0);
  const [single, setSingle] = useState("");
  const [values, setValues] = useState([]);
  const [result, setResult] = useState(null);
  const [status, setStatus] = useState("ready");
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [saveRestart, setSaveRestart] = useState(false);
  const sequence = useRef(0);
  const saveLock = useRef(false);
  const request = useRef(null);
  const alive = useRef(true);
  const invalidate = useCallback(() => { sequence.current++; }, []);
  useEffect(() => { alive.current = true; return () => { alive.current = false; invalidate(); }; }, [invalidate]);

  useEffect(() => {
    if (!contract) return;
    sequence.current++;
    setSingle(String(contract.base.weights[0]));
    setValues(contract.base.weights.map(String));
    setResult(contract.base);
    setStatus("ready");
    setIndex(0);
    setMode("single");
    request.current = null;
  }, [contract]);

  if (!contract) return <Alert severity="warning">The official Lab contract is unavailable.</Alert>;

  const weight = parseLabWeight(single);
  const vector = mode === "single"
    ? weight === null ? null : previewCriterionWeights(contract.base.weights, index, weight)
    : parseLabWeights(values);
  const dirty = () => {
    sequence.current++;
    setResult(null); setStatus("edited"); setMessage(""); setSaveMessage(""); setSaveRestart(false); request.current = null;
  };
  const reset = (nextIndex = index, nextMode = mode) => {
    sequence.current++;
    setIndex(nextIndex); setMode(nextMode);
    setSingle(String(contract.base.weights[nextIndex]));
    setValues(contract.base.weights.map(String));
    setResult(contract.base); setStatus("ready"); setMessage(""); setSaveMessage(""); setSaveRestart(false); request.current = null;
  };
  const run = async () => {
    if (!vector || saving) return;
    const ticket = ++sequence.current;
    setStatus("loading"); setMessage(""); setResult(null); request.current = null;
    const input = mode === "single"
      ? { criterionId: contract.criterionIds[index], weight }
      : { weights: contract.criterionIds.map((criterionId, i) => ({ criterionId, weight: vector[i] })) };
    try {
      const response = await experimentalLabClient.run(issue.id, contract.token, input);
      if (sequence.current !== ticket) return;
      if (!response?.success) {
        setStatus(response?.status === 409 ? "stale" : "error");
        setMessage(response?.message || "The calculation failed."); return;
      }
      if (response.data?.status === "pending") {
        setStatus("pending"); setMessage("Calculation is pending. Run again to check the same weights."); return;
      }
      const entry = response.data?.entry;
      if (response.data?.status !== "ready" || !validSensitivityEntry(entry, contract.count)) {
        setStatus("error"); setMessage("The calculation returned an invalid result."); return;
      }
      setResult(entry); setStatus("ready");
    } catch {
      if (sequence.current === ticket) { setStatus("error"); setMessage("The calculation failed."); }
    }
  };
  const save = async () => {
    if (saveLock.current || status !== "ready" || !result || !name.trim()) return;
    const payload = {
      targetModelId: contract.token.modelId, scenarioName: name.trim(), scenarioDescription: description.trim(),
      experimentalLab: { version: 1, base: contract.token, hash: result.hash,
        input: { weights: contract.criterionIds.map((criterionId, i) => ({ criterionId, weight: result.weights[i] })) } },
    };
    const fingerprint = JSON.stringify(payload);
    if (request.current?.fingerprint !== fingerprint) {
      const id = newRequestId();
      if (!id) { setSaveMessage("A secure request ID could not be generated."); return; }
      request.current = { fingerprint, id };
    }
    const requestId = request.current.id;
    saveLock.current = true; setSaving(true); setSaveMessage(""); setSaveRestart(false);
    try {
      const response = await createIssueScenario({ issueId: issue.id, ...payload,
        experimentalLab: { ...payload.experimentalLab, requestId } });
      if (!alive.current) return;
      if (!response?.success) {
        setSaveMessage(response?.message || "The scenario could not be saved.");
        setSaveRestart(response?.error?.code === "LAB_SCENARIO_RESTART");
      } else if (response.data?.status === "pending") {
        setSaveMessage("Save is pending. Retry to check the same request.");
      } else if (response.data?.scenarioId) {
        setSaveMessage("Scenario saved."); showSnackbarAlert("Scenario saved.", "success");
        await refreshPayload();
      } else setSaveMessage("The save response was incomplete. Retry the same request.");
    } catch {
      if (alive.current) setSaveMessage("The save could not be confirmed. Retry the same request.");
    } finally {
      saveLock.current = false;
      if (alive.current) setSaving(false);
    }
  };
  const canSave = account?.id === issue.owner?.id;
  const ranking = result && status === "ready" ? result.ranking.map((i) => ({
    id: contract.alternativeIds[i], name: contract.alternatives[i], position: result.ranks[i], score: result.scores[i],
  })) : null;
  const entered = mode === "single" ? vector : values.map(parseLabWeight);
  const sum = entered?.every((value) => value !== null) ? entered.reduce((a, b) => a + b, 0) : null;
  return <Stack spacing={2} sx={{ minWidth: 0, width: "100%" }}>
    <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "center" }} gap={1}>
      <Box><Typography variant="h5" component="h2">Experimental Lab</Typography>
        <Typography color="text.secondary">Explore exact TOPSIS results without changing the official execution.</Typography></Box>
      <Button color="secondary" startIcon={<VisibilityOutlinedIcon />} onClick={onViewBase}>View official base in Analysis</Button>
    </Stack>
    {data.status === "partial" && <Alert severity="info">Some sampled results are unavailable. You can still run an exact experiment.</Alert>}
    <Stack component="section" aria-label="Input" spacing={1.5} sx={{ borderTop: "1px solid", borderColor: "divider", pt: 2 }}>
      <Typography variant="h6" component="h3">Input</Typography>
      <ToggleButtonGroup exclusive size="small" color="secondary" value={mode} aria-label="Weight editing mode"
        onChange={(_, next) => { if (next && !saving) reset(index, next); }}>
        <ToggleButton value="single">One criterion</ToggleButton><ToggleButton value="vector">Full vector</ToggleButton>
      </ToggleButtonGroup>
      {mode === "single" ? <Stack spacing={1}>
        <FormControl color="secondary" size="small" fullWidth disabled={saving}><InputLabel id="lab-criterion">Criterion</InputLabel>
          <Select labelId="lab-criterion" label="Criterion" value={index} onChange={(event) => reset(Number(event.target.value))}>
            {contract.criteria.map((label, i) => <MenuItem key={contract.criterionIds[i]} value={i}>{label}</MenuItem>)}
          </Select></FormControl>
        <TextField color="secondary" label="Weight (0–1)" type="number" value={single} disabled={saving}
          inputProps={{ step: "any", min: 0, max: 1 }} onChange={(e) => { dirty(); setSingle(e.target.value); }} />
        <Slider color="secondary" aria-label="Criterion weight" min={0} max={1} step={0.01} value={weight ?? 0} disabled={saving}
          onChange={(_, value) => { dirty(); setSingle(String(value)); }} />
        <Typography variant="body2" color="text.secondary">Other weights are redistributed proportionally to their base values.</Typography>
      </Stack> : <Stack spacing={1}>
        <Typography variant="body2" color="text.secondary">Edit each weight directly. The full vector must sum to 1.</Typography>
        {contract.criteria.map((label, i) => <Box key={contract.criterionIds[i]} sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "minmax(120px, 1fr) minmax(100px, 2fr)" }, alignItems: "center", gap: 1 }}>
          <TextField color="secondary" label={label} type="number" value={values[i] ?? ""} disabled={saving}
            inputProps={{ step: "any", min: 0, max: 1 }} onChange={(e) => { dirty(); setValues((old) => old.map((v, j) => i === j ? e.target.value : v)); }} />
          <Slider color="secondary" aria-label={`${label} weight`} min={0} max={1} step={0.01}
            value={parseLabWeight(values[i]) ?? 0} disabled={saving} onChange={(_, value) => {
              dirty(); setValues((old) => old.map((v, j) => i === j ? String(value) : v));
            }} />
        </Box>)}
      </Stack>}
      {!vector && <Alert severity="warning">Enter valid weights between 0 and 1. A full vector must sum to 1.</Alert>}
      <Box>
        <Typography variant="subtitle2">Current configuration</Typography>
        <Box component="table" aria-label="Current weight configuration" sx={tableSx}>
          <thead><tr><th scope="col">Criterion</th><th scope="col">Weight</th></tr></thead>
          <tbody>{contract.criteria.map((label, i) => <tr key={contract.criterionIds[i]}>
            <th scope="row">{label}</th><td>{String(entered?.[i] ?? "—")}</td>
          </tr>)}</tbody>
          <tfoot><tr><th scope="row">Sum</th><td>{sum === null ? "—" : String(sum)}</td></tr></tfoot>
        </Box>
      </Box>
      <Stack direction="row" gap={1} flexWrap="wrap">
        <Button color="secondary" variant="contained" startIcon={<PlayArrowRoundedIcon />} onClick={run} disabled={!vector || status === "loading" || saving}>Run</Button>
        <Button color="secondary" variant="outlined" startIcon={<RestartAltRoundedIcon />} onClick={() => reset()} disabled={saving}>Reset to base</Button>
      </Stack>
    </Stack>
    <Stack component="section" aria-label="Experimental result" spacing={1} sx={{ borderTop: "1px solid", borderColor: "divider", pt: 2 }}>
      <Typography variant="h6" component="h3">Experimental result (Relative closeness C)</Typography>
      <Box aria-live="polite">
        {status === "loading" && <Stack direction="row" gap={1} alignItems="center"><CircularProgress size={18} /><Typography>Calculating…</Typography></Stack>}
        {status === "edited" && <Typography color="text.secondary">Run to calculate these weights.</Typography>}
        {["pending", "error", "stale"].includes(status) && <Alert severity={status === "pending" ? "info" : "error"}
          action={status === "stale" ? <Button color="secondary" onClick={onReload}>Reload</Button> : undefined}>{message}</Alert>}
      </Box>
      {ranking && <Box>
        {!result.discriminates && <Alert severity="info">These weights do not distinguish the alternatives.</Alert>}
        <Typography variant="caption" color="text.secondary">Bars use the fixed C scale from 0 to 1.</Typography>
        <FinalResultRanking ranking={ranking} scale="unit" label="Experimental result ranking" />
      </Box>}
    </Stack>
    {canSave && <Stack spacing={1.25} sx={{ borderTop: "1px solid", borderColor: "divider", pt: 2 }}>
      <Typography variant="h6" component="h3">Save as a scenario</Typography>
      <TextField color="secondary" label="Scenario name" value={name} disabled={saving} inputProps={{ maxLength: 120 }}
        onChange={(e) => { setName(e.target.value); request.current = null; setSaveMessage(""); setSaveRestart(false); }} />
      <TextField color="secondary" label="Description" value={description} disabled={saving} multiline inputProps={{ maxLength: 320 }}
        onChange={(e) => { setDescription(e.target.value); request.current = null; setSaveMessage(""); setSaveRestart(false); }} />
      <Button color="secondary" variant="outlined" startIcon={<SaveOutlinedIcon />} onClick={save} disabled={saving || saveRestart || status !== "ready" || !result || !name.trim() || saveMessage === "Scenario saved."}>
        {saving ? "Saving…" : "Save scenario"}
      </Button>
      {saveMessage && <Typography role="status">{saveMessage}</Typography>}
      {saveRestart && <Button color="secondary" onClick={() => { request.current = null; setSaveRestart(false); setSaveMessage(""); }}>Start a new save request</Button>}
    </Stack>}
  </Stack>;
}

export default function ExperimentalLabSection() {
  const { dialog, lab, resultsAnalysisNavigation, resultsAnalysis } = useFinishedIssueDialogContext();
  const issue = dialog.payload?.issue;
  const data = lab.data;
  const named = useMemo(() => data ? { ...data,
    criterionNames: dialog.payload?.criteria?.nodes, alternativeNames: dialog.payload?.alternatives } : null,
  [data, dialog.payload?.criteria?.nodes, dialog.payload?.alternatives]);
  if (!lab.show || !issue || !data) return <Alert severity="info">Experimental Lab is unavailable.</Alert>;
  return <LabEditor key={`${issue.id}:${data.base?.snapshotHash}`} issue={issue} data={named}
    refreshPayload={lab.refreshPayload} showSnackbarAlert={lab.showSnackbarAlert} onReload={lab.retry}
    onViewBase={() => { resultsAnalysis.selection.setSelection(["base"]); resultsAnalysisNavigation.setActiveView("visualizations"); }} />;
}
