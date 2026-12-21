import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Button, Slider, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { waspasExperimentClient } from "../../../../services/experimentalLab.service.js";
import { FinishedIssueDialogContext } from "../../context/finishedIssueDialog.context";
import FinalResultRanking from "../dashboard/components/FinalResultRanking.jsx";
import ExperimentalLabPanel from "./ExperimentalLabPanel.jsx";
import { useLabSliderPreview } from "./useLabSliderPreview.js";
import { parseLabWeight, parseLabWeights } from "./labWeights.js";
import WaspasScenarioSave from "./WaspasScenarioSave.jsx";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function Editor({ issue, lab, names, labContext }) {
  const issueId = issue.id;
  const [lambda, setLambda] = useState(String(lab.lambda));
  const [mode, setMode] = useState("single");
  const [index, setIndex] = useState(0);
  const [single, setSingle] = useState(String(lab.weights[0]));
  const [values, setValues] = useState(lab.weights.map(String));
  const [confirmed, setConfirmed] = useState(null);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const l = parseLabWeight(lambda), parsed = values.map(parseLabWeight), s = parseLabWeight(single);
  const weights = mode === "single" ? { criterionId: lab.criterionIds[index], weight: s }
    : { weights: lab.criterionIds.map((criterionId, i) => ({ criterionId, weight: parsed[i] })) };
  const valid = l !== null && (mode === "single" ? s !== null && (s === lab.weights[index]
    || lab.weights.some((w, j) => j !== index && w > 0) || s === 1)
    : !!parseLabWeights(values) || same(parsed, lab.weights));
  const input = { lambda: l, weights };
  const key = valid ? JSON.stringify(input) : null;
  const latestKey = useRef(key);
  latestKey.current = key;
  const rowsValid = data => data?.base?.snapshotHash === lab.base.snapshotHash && typeof data.hash === "string"
    && typeof data.previewToken === "string" && data.previewToken.length > 0
    && Array.isArray(data.scores) && data.scores.length === lab.alternativeIds.length
    && data.scores.every(Number.isFinite) && Array.isArray(data.ranks) && data.ranks.length === data.scores.length
    && data.ranks.every(v => Number.isInteger(v) && v >= 1 && v <= data.scores.length)
    && ["ranked", "shared-lead", "no-discrimination"].includes(data.status)
    && Array.isArray(data.ranking) && data.ranking.length === data.scores.length && new Set(data.ranking).size === data.scores.length
    && data.ranking.every(i => Number.isInteger(i) && i >= 0 && i < data.scores.length);
  const preview = useLabSliderPreview({ scope: lab.base.snapshotHash, inputKey: key, input, enabled: valid,
    localPreview: value => {
      const hit = lab.grid?.curves?.variants?.find(v => v.inputs?.some(i => same(i, value)));
      return hit ? { ...hit, base: lab.base } : null;
    },
    confirm: async (value, signal) => {
      const response = await waspasExperimentClient.preview(issueId, lab.base, value, signal);
      return response?.success && rowsValid(response.data) ? { status: "ready", value: response.data }
        : { status: response?.status === 409 ? "stale" : "error" };
    } });
  useEffect(() => { setConfirmed(null); setMessage(""); }, [key]);
  const confirm = async () => {
    if (!preview.confirmed || !key) return;
    const response = await waspasExperimentClient.confirm(issueId, lab.base, input, preview.confirmed.hash,
      preview.confirmed.previewToken).catch(() => null);
    if (latestKey.current !== key) return;
    if (response?.success && rowsValid(response.data) && response.data.confirmed && response.data.hash === preview.confirmed.hash
      && typeof response.data.confirmationToken === "string" && response.data.confirmationToken.length > 0)
      setConfirmed({ key, data: response.data });
    else setMessage("Confirmation is unavailable. Reload the issue if its execution changed.");
  };
  const display = preview.isLive || preview.confirmed ? preview.display : null;
  const ranking = display?.ranking?.map(i => ({ id: lab.alternativeIds[i], name: names.get(lab.alternativeIds[i]) || lab.alternativeIds[i],
    position: display.ranks[i], score: display.scores[i] })) || [];
  const decoration = display?.status === "no-discrimination" ? { neutral: true, leaderIds: [], lastIds: [] }
    : display?.status === "shared-lead" ? { leaderIds: ranking.filter(a => a.position === 1).map(a => a.id),
      lastIds: ranking.filter(a => a.position === Math.max(...ranking.map(b => b.position))).map(a => a.id) } : null;
  return <ExperimentalLabPanel title="WASPAS experiments" description="Explore the balance and criterion weights using the recorded expert evaluations.">
    <Stack component="section" aria-label="Inputs" spacing={1.5} sx={{ borderTop: 1, borderColor: "divider", pt: 2 }}>
    <Typography variant="h6" component="h3">Inputs</Typography>
    <Typography>Balance λ</Typography>
    <TextField label="Balance λ" type="number" value={lambda} disabled={saving} onChange={e => setLambda(e.target.value)} />
    <Slider color="experimentalLab" aria-label="Balance λ" min={0} max={1} step={.01} value={l ?? lab.lambda} disabled={saving}
      onChange={(_,v) => setLambda(String(v))} {...preview.sliderProps} />
    <ToggleButtonGroup exclusive size="small" color="experimentalLab" value={mode} aria-label="Weight editing mode" disabled={saving}
      onChange={(_, next) => { if (next) setMode(next); }}>
      <ToggleButton value="single">One criterion</ToggleButton><ToggleButton value="full">Full vector</ToggleButton>
    </ToggleButtonGroup>
    {mode === "single" ? <>
      <TextField select label="Criterion" value={index} disabled={saving} onChange={e => { const i = Number(e.target.value); setIndex(i); setSingle(String(lab.weights[i])); }}
        slotProps={{ select: { native: true } }}>
        {lab.criterionIds.map((id,i) => <option key={id} value={i}>{names.get(id) || id}</option>)}
      </TextField>
      <TextField label="Criterion weight" type="number" value={single} disabled={saving} onChange={e => setSingle(e.target.value)} />
      <Slider color="experimentalLab" aria-label="Criterion weight" min={0} max={1} step={.01} value={s ?? 0} disabled={saving}
        onChange={(_,v) => setSingle(String(v))} {...preview.sliderProps} />
      <Typography variant="caption">Other weights retain their relative proportions.</Typography>
    </> : lab.criterionIds.map((id,i) => <Stack key={id} spacing={1}>
      <TextField label={names.get(id) || id} type="number" value={values[i]} disabled={saving}
        onChange={e => setValues(old => old.map((v,j) => i === j ? e.target.value : v))} />
      <Slider color="experimentalLab" aria-label={`${names.get(id) || id} weight`} min={0} max={1} step={.01} value={parsed[i] ?? 0} disabled={saving}
        onChange={(_,v) => setValues(old => old.map((w,j) => i === j ? String(v) : w))} {...preview.sliderProps} />
    </Stack>)}
    <Button color="experimentalLab" disabled={saving} onClick={() => { setLambda(String(lab.lambda)); setValues(lab.weights.map(String)); setSingle(String(lab.weights[index])); }}>Reset inputs</Button>
    {!valid && <Alert severity="warning">Enter valid weights summing to one and a balance between zero and one.</Alert>}
    </Stack>
    <Stack component="section" aria-label="Experimental result" spacing={1} sx={{ borderTop: 1, borderColor: "divider", pt: 2 }}>
    <Typography variant="h6" component="h3">Experimental Result</Typography>
    {ranking.length > 0 && <Box sx={{ "& [role=table] > [role=row]:first-child": { bgcolor: "background.paper", borderColor: "divider" } }}>
      <FinalResultRanking ranking={ranking} decoration={decoration} animate label="Experimental ranking" unitLabel="Score" />
    </Box>}
    {display?.status === "no-discrimination" && <Typography variant="body2">The recorded criteria do not distinguish these alternatives.</Typography>}
    <Typography variant="caption">{confirmed?.key === key ? "Server confirmation complete." : preview.status === "ready" ? "Server preview ready." : "Preview awaiting confirmation."}</Typography>
    <Button color="experimentalLab" disabled={!preview.confirmed || !valid || confirmed?.key === key} onClick={confirm}>Confirm on server</Button>
    {(message || ["error","stale"].includes(preview.status)) && <Alert severity="warning">{message || "The snapshot is unavailable or changed."}</Alert>}
    </Stack>
    <WaspasScenarioSave issue={issue} base={lab.base} input={input} confirmed={confirmed?.key === key ? confirmed.data : null}
      onSavingChange={setSaving} onConfirmationExpired={() => setConfirmed(null)}
      refreshPayload={labContext?.refreshPayload} showSnackbarAlert={labContext?.showSnackbarAlert} />
  </ExperimentalLabPanel>;
}

export default function WaspasExperiments() {
  const dialog = useContext(FinishedIssueDialogContext);
  const issueId = dialog?.dialog?.payload?.issue?.id;
  const payload = dialog?.dialog?.payload;
  const names = useMemo(() => new Map([...(payload?.alternatives || []), ...(payload?.criteria?.nodes || [])].map(x => [x.id,x.name])), [payload]);
  const [lab, setLab] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!issueId) return undefined;
    const controller = new AbortController();
    let active = true;
    setLab(null); setError(false);
    waspasExperimentClient.read(issueId, controller.signal).then(r => {
      if (active && r?.success && r.data?.base && Array.isArray(r.data.weights) && Array.isArray(r.data.criterionIds)
        && Array.isArray(r.data.alternativeIds)) setLab(r.data);
      else if (active) setError(true);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; controller.abort(); };
  }, [issueId]);
  return error ? <Alert severity="warning">WASPAS experiments are unavailable.</Alert> : lab
    ? <Editor key={lab.base.snapshotHash} issue={payload.issue} lab={lab} names={names} labContext={dialog?.lab} />
    : <Typography>Loading experiments…</Typography>;
}
