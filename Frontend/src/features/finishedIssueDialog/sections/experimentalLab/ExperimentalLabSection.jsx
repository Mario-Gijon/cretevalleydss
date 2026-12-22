import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Button, FormControl, InputLabel, MenuItem, Select, Slider, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { useAuthContext } from "../../../../context/auth/auth.context";
import RestartAltRoundedIcon from "@mui/icons-material/RestartAltRounded";
import SaveOutlinedIcon from "@mui/icons-material/SaveOutlined";
import FinalResultRanking from "../dashboard/components/FinalResultRanking.jsx";
import { experimentalLabClient } from "../../../../services/experimentalLab.service.js";
import { createIssueScenario } from "../../../../services/issue.service.js";
import { useFinishedIssueDialogContext } from "../../context/finishedIssueDialog.context";
import { previewCriterionWeights, readSensitivityContract, validSensitivityEntry } from "../resultsAnalysis/logic/sensitivityWeights.js";
import { parseLabWeight, parseLabWeights } from "./labWeights.js";
import ExperimentalLabPanel from "./ExperimentalLabPanel.jsx";
import { useLabSliderPreview } from "./useLabSliderPreview.js";
import { makeRankingDecoration } from "../dashboard/logic/selectRankingDecoration.js";
import { readTopsisCurve, sameLabBase, trustedTopsisDecoration } from "./topsisSliderPreview.js";
import { formatLabScore } from "./labPresentation.js";

const tableSx = { borderCollapse: "collapse", width: "100%", tableLayout: "fixed",
  "& th, & td": { textAlign: "left", p: 0.75, borderBottom: "1px solid", borderColor: "divider", overflowWrap: "anywhere" } };
const formatWeight = (value) => Number.isFinite(value) ? String(Number(value.toFixed(3))) : "—";

function WeightField({ label, value, disabled, onChange }) {
  const [focused, setFocused] = useState(false);
  const parsed = parseLabWeight(value);
  return <TextField color="experimentalLab" size="small" label={label} type="number" disabled={disabled}
    value={focused || parsed === null ? value : formatWeight(parsed)}
    inputProps={{ step: "any", min: 0, max: 1 }} onFocus={() => setFocused(true)}
    onBlur={() => setFocused(false)} onChange={onChange} />;
}

function newRequestId() {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  if (typeof globalThis.crypto?.getRandomValues !== "function") return null;
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function LabEditor({ issue, data, suppliedContract, transport, refreshPayload, showSnackbarAlert, onReload }) {
  const { value: account } = useAuthContext();
  const contract = useMemo(() => suppliedContract ?? readSensitivityContract(data, {
    criteria: data.criterionNames, alternatives: data.alternativeNames,
  }), [data, suppliedContract]);
  const [mode, setMode] = useState("single");
  const [index, setIndex] = useState(0);
  const [single, setSingle] = useState("");
  const [values, setValues] = useState([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [saveRestart, setSaveRestart] = useState(false);
  const saveLock = useRef(false);
  const request = useRef(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  useEffect(() => {
    if (!contract) return;
    setSingle(String(contract.base.weights[0]));
    setValues(contract.base.weights.map(String));
    setIndex(0);
    setMode("single");
    request.current = null;
  }, [contract]);

  const weight = parseLabWeight(single);
  const spec = useMemo(() => {
    if (!contract) return null;
    const currentWeight = parseLabWeight(single);
    const vector = mode === "single"
      ? currentWeight === null ? null : (transport?.singleWeights
        ? transport.singleWeights(contract, index, currentWeight) : previewCriterionWeights(contract.base.weights, index, currentWeight))
      : parseLabWeights(values) ?? (values.every((v, i) => parseLabWeight(v) === contract.base.weights[i]) ? [...contract.base.weights] : null);
    if (!vector) return null;
    const input = mode === "single" ? { criterionId: contract.criterionIds[index], weight: currentWeight }
      : { weights: contract.criterionIds.map((criterionId, i) => ({ criterionId, weight: vector[i] })) };
    return { input, vector, key: JSON.stringify([contract.token.snapshotHash, input]) };
  }, [contract, mode, index, single, values, transport]);
  const vector = spec?.vector ?? null;
  const preview = useLabSliderPreview({
    scope: contract ? JSON.stringify(contract.token) : null,
    inputKey: spec?.key ?? null, input: spec?.input, enabled: !!spec,

    curveKey: mode === "single" && (!transport || transport.loadCurve) && contract && spec ? contract.criterionIds[index] : null,
    loadCurve: async (criterionId, signal) => {
      if (transport?.loadCurve) return transport.loadCurve(issue.id, contract, criterionId, signal);
      const response = await experimentalLabClient.sliderCurve(issue.id, contract.token, criterionId, signal);
      if (response?.status === 409) return { status: "stale", message: response.message };
      return response?.success ? readTopsisCurve(response.data, contract, index) : null;
    },
    readCurve: (grid, input) => grid.get?.(input?.weight) ?? null,
    confirm: transport ? (input, signal) => transport.confirm(issue.id, contract, input, signal) : async (input, signal) => {
      const response = await experimentalLabClient.preview(issue.id, contract.token, input, signal);
      const entry = response?.data?.entry;
      const expected = input.criterionId
        ? previewCriterionWeights(contract.base.weights, contract.criterionIds.indexOf(input.criterionId), input.weight)
        : input.weights?.map((w) => w.weight);
      const matches = validSensitivityEntry(entry, contract.count) && expected
        && entry.weights.every((w, i) => Math.abs(w - expected[i]) <= 1e-12);
      if (!response?.success || response.data?.status !== "ready" || !sameLabBase(response.data?.base, contract.token)
        || JSON.stringify(response.data?.input) !== JSON.stringify(input) || response.data.hash !== entry?.hash || !matches)
        return { status: response?.status === 409 ? "stale" : "error", message: response?.message };
      if (typeof response.data.confirmationToken !== "string" || !response.data.confirmationToken) return { status: "error" };
      return { status: "ready", value: { ...entry, confirmationToken: response.data.confirmationToken } };
    },
  });
  const result = preview.display || (contract?.base?.ranking ? contract.base : null);
  const status = preview.status;
  const message = preview.message;

  if (!contract) return <Alert severity="warning">The official Lab contract is unavailable.</Alert>;

  const dirty = () => {
    setSaveMessage(""); setSaveRestart(false); request.current = null;
  };
  const reset = (nextIndex = index, nextMode = mode) => {
    dirty(); setIndex(nextIndex); setMode(nextMode);
    setSingle(String(contract.base.weights[nextIndex])); setValues(contract.base.weights.map(String));
  };
  const save = async () => {
    if (saveLock.current || status !== "ready" || !preview.confirmed || !spec || !name.trim()) return;
    const payload = {
      targetModelId: contract.token.modelId, scenarioName: name.trim(), scenarioDescription: description.trim(),
      experimentalLab: { version: 1, base: contract.token, hash: preview.confirmed.hash, confirmationToken: preview.confirmed.confirmationToken,
        input: { weights: contract.criterionIds.map((criterionId, i) => ({ criterionId, weight: preview.confirmed.weights[i] })) } },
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
      const body = { ...payload, experimentalLab: { ...payload.experimentalLab, requestId } };
      const response = transport ? await transport.save(issue.id, body) : await createIssueScenario({ issueId: issue.id, ...body });
      if (!alive.current) return;
      if (!response?.success) {
        setSaveMessage(response?.message || "The scenario could not be saved.");
        setSaveRestart(response?.error?.code === "LAB_SCENARIO_RESTART");
        if (transport && response?.error?.code === "LAB_BASE_STALE") {
          request.current = null; onReload?.(); return;
        }
        if (["LAB_PREVIEW_STALE", "LAB_BASE_STALE"].includes(response?.error?.code)) {
          request.current = null;
          preview.retry();
        }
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
  const canSave = Boolean(account?.id && issue?.id);
  const ranking = result ? result.ranking.map((i) => ({
    id: contract.alternativeIds[i], name: contract.alternatives[i], position: result.ranks[i], score: result.scores[i],
  })) : null;
  const entered = mode === "single" ? vector : values.map(parseLabWeight);
  const sum = entered?.every((value) => value !== null) ? entered.reduce((a, b) => a + b, 0) : null;
  return <ExperimentalLabPanel>
    <Stack component="section" aria-label="Inputs" spacing={1.5} sx={{ borderTop: "1px solid", borderColor: "divider", pt: 2 }}>
      <Typography variant="h6" component="h3">Inputs</Typography>
      {data?.status === "partial" && <Alert severity="info">Some sampled results are unavailable. You can still edit weights for an exact experiment.</Alert>}
      <ToggleButtonGroup exclusive size="small" color="experimentalLab" value={mode} aria-label="Weight editing mode"
        onChange={(_, next) => { if (next && !saving) reset(index, next); }}>
        <ToggleButton value="single">One criterion</ToggleButton><ToggleButton value="vector">Full vector</ToggleButton>
      </ToggleButtonGroup>
      {mode === "single" ? <Stack spacing={1}>
        <FormControl color="experimentalLab" size="small" fullWidth disabled={saving}><InputLabel id="lab-criterion">Criterion</InputLabel>
          <Select labelId="lab-criterion" label="Criterion" value={index} onChange={(event) => reset(Number(event.target.value))}>
            {contract.criteria.map((label, i) => <MenuItem key={contract.criterionIds[i]} value={i}>{label}</MenuItem>)}
          </Select></FormControl>
        <WeightField label="Weight (0–1)" value={single} disabled={saving} onChange={(e) => { dirty(); setSingle(e.target.value); }} />
        <Slider color="experimentalLab" aria-label="Criterion weight" min={0} max={1} step={0.01} value={weight ?? 0} disabled={saving}
          onChange={(_, value) => { dirty(); setSingle(String(value)); }} {...preview.sliderProps} />
        <Typography variant="body2" color="text.secondary">{transport?.redistributionText ?? "Other weights are redistributed proportionally to their base values."}</Typography>
      </Stack> : <Stack spacing={1}>
        <Typography variant="body2" color="text.secondary">Edit each weight directly. The full vector must sum to 1.</Typography>
        {contract.criteria.map((label, i) => <Box key={contract.criterionIds[i]} sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "minmax(120px, 1fr) minmax(100px, 2fr)" }, alignItems: "center", gap: 1 }}>
          <WeightField label={label} value={values[i] ?? ""} disabled={saving} onChange={(e) => { dirty(); setValues((old) => old.map((v, j) => i === j ? e.target.value : v)); }} />
          <Slider color="experimentalLab" aria-label={`${label} weight`} min={0} max={1} step={0.01}
            value={parseLabWeight(values[i]) ?? 0} disabled={saving} onChange={(_, value) => {
              dirty(); setValues((old) => old.map((v, j) => i === j ? String(value) : v));
            }} {...preview.sliderProps} />
        </Box>)}
      </Stack>}
      {!vector && <Alert severity="warning">Enter valid weights between 0 and 1. A full vector must sum to 1.
        {sum !== null && Number(sum.toFixed(3)) === 1 && Math.abs(sum - 1) > 1e-12 && " The displayed sum rounds to 1, but the exact sum is invalid."}</Alert>}
      <Box component={mode === "single" ? "details" : "div"}>
        {mode === "single" ? <Box component="summary" sx={{ cursor: "pointer" }}>Current configuration</Box> : <Typography variant="subtitle2">Current configuration</Typography>}
        <Box component="table" aria-label="Current weight configuration" sx={tableSx}>
          <thead><tr><th scope="col">Criterion</th><th scope="col">Weight</th></tr></thead>
          <tbody>{contract.criteria.map((label, i) => <tr key={contract.criterionIds[i]}>
            <th scope="row">{label}</th><td>{formatWeight(entered?.[i])}</td>
          </tr>)}</tbody>
          <tfoot><tr><th scope="row">Sum</th><td>{formatWeight(sum)}</td></tr></tfoot>
        </Box>
      </Box>
      <Stack direction="row" gap={1} flexWrap="wrap">
        <Button color="experimentalLab" variant="outlined" startIcon={<RestartAltRoundedIcon />} onClick={() => reset()} disabled={saving}>Reset to base</Button>
      </Stack>
    </Stack>
    <Stack component="section" aria-label="Experimental result" spacing={1} sx={{ borderTop: "1px solid", borderColor: "divider", pt: 2 }}>
      <Typography variant="h6" component="h3">Experimental Result</Typography>
      <Box aria-live="polite">
        {preview.curveGap && <Typography color="text.secondary">This weight has no defined result. The previous ranking is shown.</Typography>}
        {status === "loading" && !ranking && <Typography color="text.secondary">
          {preview.interacting ? "Release to confirm these weights." : "Waiting for a confirmed result."}
        </Typography>}
        {status !== "ready" && ranking && <Typography color="text.secondary">{preview.isLive
          ? "Live preview. Saving requires confirmation."
          : preview.previousKey === spec?.key ? "Last confirmed ranking for these weights."
            : "Previous confirmed ranking. It does not reflect the current weights."}</Typography>}
        {["error", "stale"].includes(status) && <Alert severity="error"
          action={status === "stale" ? <Button color="experimentalLab" onClick={onReload}>Reload</Button> :
            <Button color="experimentalLab" onClick={preview.retry}>Retry</Button>}>{message || "The calculation failed."}</Alert>}
      </Box>
      {ranking && <Box>
        {!result.discriminates && <Alert severity="info">These weights do not distinguish the alternatives.</Alert>}
        <FinalResultRanking ranking={ranking.map((r) => ({ ...r, formattedScore: formatLabScore(r.score) }))}
          scale="unit" unitLabel={transport?.unitLabel ?? "C"} decoration={transport ? makeRankingDecoration(ranking, ranking.map(r => r.position)) : trustedTopsisDecoration(ranking)} label="Experimental result ranking" />
      </Box>}
      {preview.curveSource === "unavailable" && <Typography variant="caption" color="text.secondary">Exact samples are unavailable. Individual weights are confirmed on demand.</Typography>}
      {preview.curveSource === "on-demand" && <Typography variant="caption" color="text.secondary">Samples were calculated on demand.</Typography>}
      {preview.curveSource === "legacy" && <Typography variant="caption" color="text.secondary">
        No stored grid was available. This curve was calculated on demand.
      </Typography>}
    </Stack>
    {canSave && <Stack spacing={1.25} sx={{ borderTop: "1px solid", borderColor: "divider", pt: 2 }}>
      <Typography variant="h6" component="h3">Save as a scenario</Typography>
      <TextField color="experimentalLab" label="Scenario name" value={name} disabled={saving} inputProps={{ maxLength: 120 }}
        onChange={(e) => { setName(e.target.value); request.current = null; setSaveMessage(""); setSaveRestart(false); }} />
      <TextField color="experimentalLab" label="Description" value={description} disabled={saving} multiline inputProps={{ maxLength: 320 }}
        onChange={(e) => { setDescription(e.target.value); request.current = null; setSaveMessage(""); setSaveRestart(false); }} />
      <Button color="experimentalLab" variant="outlined" startIcon={<SaveOutlinedIcon />} onClick={save} disabled={saving || saveRestart || status !== "ready" || !preview.confirmed || !spec || !name.trim() || saveMessage === "Scenario saved."}>
        {saving ? "Saving…" : "Save scenario"}
      </Button>
      {saveMessage && <Typography role="status">{saveMessage}</Typography>}
      {saveRestart && <Button color="experimentalLab" onClick={() => { request.current = null; setSaveRestart(false); setSaveMessage(""); }}>Start a new save request</Button>}
    </Stack>}
  </ExperimentalLabPanel>;
}

export default function ExperimentalLabSection() {
  const { dialog, lab } = useFinishedIssueDialogContext();
  const issue = dialog.payload?.issue;
  const data = lab.data;
  const named = useMemo(() => data ? { ...data,
    criterionNames: dialog.payload?.criteria?.nodes, alternativeNames: dialog.payload?.alternatives } : null,
  [data, dialog.payload?.criteria?.nodes, dialog.payload?.alternatives]);
  if (!lab.show || !issue || !data) return <Alert severity="info">Experimental Lab is unavailable.</Alert>;
  return <LabEditor key={`${issue.id}:${data.base?.snapshotHash}`} issue={issue} data={named}
    refreshPayload={lab.refreshPayload} showSnackbarAlert={lab.showSnackbarAlert} onReload={lab.retry} />;
}
