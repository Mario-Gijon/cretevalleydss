import { useEffect, useRef, useState } from "react";
import { Alert, Box, Button, CircularProgress, Stack, TextField, Typography } from "@mui/material";
import { vikorStrategyClient } from "../../../../../services/experimentalLab.service.js";

function newRequestId() {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  if (typeof globalThis.crypto?.getRandomValues !== "function") return null;
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const h = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const sameBase = (a, b) => a && b && ["version", "stageResultId", "executionAttemptId", "modelId", "snapshotHash"]
  .every((k) => a[k] === b[k]);
const validPreview = (data, base, v) => sameBase(data?.base, base) && data.v === v
  && typeof data.hash === "string" && /^[a-f\d]{64}$/.test(data.hash)
  && typeof data.previewToken === "string" && data.previewToken.length > 0
  && Array.isArray(data.ranking) && data.ranking.length >= 2
  && data.ranking.every((r) => typeof r.id === "string" && typeof r.name === "string"
    && Number.isInteger(r.rank) && r.rank > 0 && Number.isFinite(r.q) && r.q >= 0 && r.q <= 1)
  && data.vikorRanking?.version === 1 && Array.isArray(data.solution);

export default function VikorScenarioPreview({ issueId, attemptId, v, valid, refreshPayload, showSnackbarAlert, onSavingChange }) {
  const [base, setBase] = useState(null);
  const [confirmed, setConfirmed] = useState(null);
  const [status, setStatus] = useState("loading");
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [restart, setRestart] = useState(false);
  const request = useRef(null);
  const saveLock = useRef(false);
  const alive = useRef(true);
  useEffect(() => { request.current = null; setSaveMessage(""); setRestart(false); }, [v, valid]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setBase(null); setConfirmed(null); setStatus("loading"); setMessage("");
    vikorStrategyClient.read(issueId, controller.signal).then((response) => {
      if (!active) return;
      if (!response?.success || response.data?.base?.executionAttemptId !== attemptId) {
        setStatus(response?.status === 409 || response?.success ? "stale" : "error");
        setMessage(response?.message || "The official VIKOR snapshot could not be confirmed.");
        return;
      }
      setBase(response.data.base);
    }).catch(() => { if (active) { setStatus("error"); setMessage("The official VIKOR snapshot could not be loaded."); } });
    return () => { active = false; controller.abort(); };
  }, [issueId, attemptId, revision]);

  useEffect(() => {
    setConfirmed(null);
    if (!base || !valid) { if (base) setStatus("invalid"); return undefined; }
    let active = true;
    const controller = new AbortController();
    setStatus("loading"); setMessage("");
    const timer = setTimeout(() => {
      vikorStrategyClient.preview(issueId, base, v, controller.signal).then((response) => {
        if (!active) return;
        if (!response?.success || !validPreview(response.data, base, v)) {
          setStatus(response?.status === 409 ? "stale" : "error");
          setMessage(response?.message || "The VIKOR preview could not be confirmed.");
          return;
        }
        setConfirmed(response.data); setStatus("ready");
      }).catch(() => { if (active) { setStatus("error"); setMessage("The VIKOR calculation failed."); } });
    }, 250);
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [base, valid, v, issueId, revision]);

  const ready = valid && status === "ready" && confirmed?.v === v && sameBase(confirmed?.base, base);
  const clearSave = () => { request.current = null; setSaveMessage(""); setRestart(false); };
  const save = async () => {
    if (!ready || !name.trim() || saveLock.current || restart || saveMessage === "Scenario saved.") return;
    const payload = { targetModelId: base.modelId, scenarioName: name.trim(), scenarioDescription: description.trim(),
      experimentalLab: { version: 2, base, input: { v }, hash: confirmed.hash, previewToken: confirmed.previewToken } };
    const fingerprint = JSON.stringify(payload);
    if (request.current?.fingerprint !== fingerprint) {
      const id = newRequestId();
      if (!id) { setSaveMessage("A secure request ID could not be generated."); return; }
      request.current = { fingerprint, id };
    }
    saveLock.current = true; setSaving(true); onSavingChange?.(true); setSaveMessage("");
    try {
      const response = await vikorStrategyClient.save(issueId, { ...payload,
        experimentalLab: { ...payload.experimentalLab, requestId: request.current.id } });
      if (!alive.current) return;
      if (!response?.success) {
        setSaveMessage(response?.message || "The scenario could not be saved.");
        setRestart(["LAB_SCENARIO_RESTART", "LAB_PREVIEW_STALE"].includes(response?.error?.code));
      } else if (response.data?.status === "pending") {
        setSaveMessage("Save is pending. Retry to check the same request.");
      } else if (response.data?.scenarioId) {
        setSaveMessage("Scenario saved."); showSnackbarAlert?.("Scenario saved.", "success");
        await refreshPayload?.();
      } else setSaveMessage("The save could not be confirmed. Retry the same request.");
    } catch { if (alive.current) setSaveMessage("The save could not be confirmed. Retry the same request."); }
    finally { saveLock.current = false; if (alive.current) setSaving(false); onSavingChange?.(false); }
  };
  return <Stack spacing={1.5}>
    <Stack aria-live="polite" spacing={1}>
      {status === "loading" && <Stack direction="row" gap={1} alignItems="center"><CircularProgress color="experimentalLab" size={18} /><Typography>Calculating…</Typography></Stack>}
      {["error", "stale"].includes(status) && <Alert severity="error" action={<Button color="experimentalLab" onClick={() => {
        if (status === "stale") refreshPayload?.();
        setRevision((n) => n + 1);
      }}>{status === "stale" ? "Reload" : "Retry"}</Button>}>{message}</Alert>}
      {status === "invalid" && <Alert severity="warning">Enter a strategy coefficient between 0 and 1.</Alert>}
      {ready && <>
        {confirmed.vikorRanking.status === "no-discrimination" && <Alert severity="info">All alternatives share Q.</Alert>}
        {confirmed.vikorRanking.status === "shared-lead" && <Alert severity="info">Several alternatives share the leading Q.</Alert>}
        <Box component="table" aria-label="Confirmed VIKOR ranking" sx={{ width: "100%", borderCollapse: "collapse",
          tableLayout: "fixed", "& th, & td": { textAlign: "left", p: .75, overflowWrap: "anywhere",
            borderBottom: "1px solid", borderColor: "divider", verticalAlign: "top" },
          "& th:first-of-type, & td:first-of-type": { width: "18%" }, "& th:last-of-type": { width: "32%" } }}>
          <thead><tr><th scope="col">Rank</th><th scope="col">Alternative</th><th scope="col">Q</th></tr></thead>
          <tbody>{confirmed.ranking.map((r) => <tr key={r.id}><td>{r.rank}</td><th scope="row">{r.name}</th>
            <td title={String(r.q)} aria-label={`Q ${String(r.q)}`}>{Number(r.q.toPrecision(8)).toString()}</td></tr>)}</tbody>
        </Box>
        <Typography variant="caption" color="text.secondary">Ranks use full precision. Displayed Q values may be rounded.</Typography>
        <Typography variant="body2">{confirmed.solution.length ? `Compromise set: ${confirmed.solution.map((id) =>
          confirmed.ranking.find((r) => r.id === id)?.name || id).join(", ")}.` : "A compromise set is not certified for this preview."}</Typography>
      </>}
    </Stack>
    <Stack spacing={1.25} sx={{ borderTop: "1px solid", borderColor: "divider", pt: 2 }}>
      <Typography variant="h6" component="h3" color="experimentalLab.main">Save as a scenario</Typography>
      <TextField color="experimentalLab" size="small" label="Scenario name" value={name} disabled={saving} inputProps={{ maxLength: 120 }}
        onChange={(e) => { setName(e.target.value); clearSave(); }} />
      <TextField color="experimentalLab" size="small" label="Description" value={description} disabled={saving} multiline inputProps={{ maxLength: 320 }}
        onChange={(e) => { setDescription(e.target.value); clearSave(); }} />
      <Button color="experimentalLab" variant="outlined" onClick={save} disabled={!ready || saving || restart || !name.trim() || saveMessage === "Scenario saved."}>
        {saving ? "Saving…" : "Save scenario"}
      </Button>
      {saveMessage && <Typography role="status">{saveMessage}</Typography>}
      {restart && <Button color="experimentalLab" onClick={() => { clearSave(); setRevision((n) => n + 1); }}>Start a new save request</Button>}
    </Stack>
  </Stack>;
}
