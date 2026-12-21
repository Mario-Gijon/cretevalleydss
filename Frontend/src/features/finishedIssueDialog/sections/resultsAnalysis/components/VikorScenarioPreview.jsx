import { useEffect, useRef, useState } from "react";
import { useLabSliderPreview } from "../../experimentalLab/useLabSliderPreview.js";
import { formatLabScore } from "../../experimentalLab/labPresentation.js";
import { Alert, Button, Stack, TextField, Typography } from "@mui/material";
import SaveOutlinedIcon from "@mui/icons-material/SaveOutlined";
import FinalResultRanking from "../../dashboard/components/FinalResultRanking.jsx";
import { makeRankingDecoration } from "../../dashboard/logic/selectRankingDecoration.js";
import { selectVikorFinalRanking } from "../../dashboard/logic/selectVikorFinalRanking.js";
import { vikorStrategyClient } from "../../../../../services/experimentalLab.service.js";
import { canonicalVikorWeights, equalWeights, readVikorGridPreview } from "../logic/vikorWeightExperiment.js";

function newRequestId() {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  if (typeof globalThis.crypto?.getRandomValues !== "function") return null;
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const h = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const baseKeys = ["stageResultId", "executionAttemptId", "modelId"];
const validBase = (base) => base?.version === 1 && baseKeys.every((key) => typeof base[key] === "string" && base[key])
  && typeof base.snapshotHash === "string" && /^[a-f\d]{64}$/.test(base.snapshotHash);
const sameBase = (a, b) => validBase(a) && validBase(b) && ["version", ...baseKeys, "snapshotHash"]
  .every((key) => a[key] === b[key]);
const previewRows = (data) => data.ranking.map((r) => ({
  id: r.id, name: r.name, position: r.rank, score: r.score,
  formattedScore: formatLabScore(r.score),
}));
const previewEvidence = (data) => selectVikorFinalRanking(
  { model: { technical: { apiModelKey: "vikor" } }, rawOutput: { vikorRanking: data.vikorRanking } }, previewRows(data));
const validPreview = (data, base, v) => sameBase(data?.base, base) && data.v === v
  && typeof data.hash === "string" && /^[a-f\d]{64}$/.test(data.hash)
  && typeof data.previewToken === "string" && data.previewToken.length > 0
  && Array.isArray(data.ranking) && data.ranking.length >= 2
  && data.ranking.every((r) => r && typeof r.id === "string" && r.id && typeof r.name === "string" && r.name.trim()
    && Number.isInteger(r.rank) && r.rank > 0 && Number.isFinite(r.q) && r.q >= 0 && r.q <= 1
    && Number.isFinite(r.score) && Math.abs(r.score - (1 - r.q)) <= 1e-12)
  && data.vikorRanking?.version === 1 && Array.isArray(data.solution)
  && new Set(data.solution).size === data.solution.length
  && data.solution.every((id) => data.ranking.some((r) => r.id === id))
  && previewEvidence(data) != null && previewEvidence(data).status !== "invalid";

export default function VikorScenarioPreview({ issueId, attemptId, v, valid, local, contract, weightLab, weights, children, refreshPayload, showSnackbarAlert, onSavingChange }) {
  const [base, setBase] = useState(weightLab?.base ?? null);
  const [officialV, setOfficialV] = useState(null);
  const [readStatus, setReadStatus] = useState("loading");
  const [readMessage, setReadMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [restart, setRestart] = useState(false);
  const request = useRef(null);
  const saveLock = useRef(false);
  const alive = useRef(true);
  const weightKey = weightLab && weights ? JSON.stringify(weights) : "";
  useEffect(() => { request.current = null; setSaveMessage(""); setRestart(false); }, [v, valid, weightKey]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  useEffect(() => {
    if (weightLab) {
      setBase(weightLab.base); setOfficialV(weightLab.v); setReadStatus("ready");
      return undefined;
    }
    let active = true;
    const controller = new AbortController();
    setBase(null); setOfficialV(null); setReadStatus("loading"); setReadMessage("");
    vikorStrategyClient.read(issueId, controller.signal).then((response) => {
      if (!active) return;
      if (!response?.success || !validBase(response.data?.base) || response.data.base.executionAttemptId !== attemptId) {
        setReadStatus(response?.status === 409 || response?.success ? "stale" : "error");
        setReadMessage(response?.message || "The official VIKOR snapshot could not be confirmed.");
        return;
      }
      setReadStatus("ready"); setOfficialV(response.data.v); setBase(response.data.base);
    }).catch(() => { if (active) { setReadStatus("error"); setReadMessage("The official VIKOR snapshot could not be loaded."); } });
    return () => { active = false; controller.abort(); };
  }, [issueId, attemptId, revision, weightLab]);

  const input = weightLab ? { v, weights } : v;
  const inputKey = valid ? weightLab ? JSON.stringify(input) : String(v) : null;
  const officialWeights = weightLab && equalWeights(weights, weightLab.weights);
  const preview = useLabSliderPreview({
    scope: base ? JSON.stringify(base) : null, inputKey, input,
    enabled: !!base && valid,
    localPreview: weightLab ? (value) => readVikorGridPreview(weightLab, contract, value)
      || (officialWeights && local ? (() => { const result = local(value.v); return result && { ...result, weights: value.weights }; })() : null)
      : contract?.attemptId === base?.executionAttemptId && contract?.v === officialV ? local : null,
    confirm: async (value, signal) => {
      const response = weightLab ? await vikorStrategyClient.previewWeights(issueId, base, value, signal)
        : await vikorStrategyClient.preview(issueId, base, value, signal);
      const expected = weightLab ? canonicalVikorWeights(value.weights) : null;
      const data = response?.data;
      const checked = weightLab && !weightLab.canSave ? { ...data, previewToken: "read-only" } : data;
      if (!response?.success || !validPreview(checked, base, weightLab ? value.v : value)
        || (weightLab && !equalWeights(data.weights, expected)))
        return { status: response?.status === 409 ? "stale" : "error",
          message: response?.message || "The VIKOR preview could not be confirmed." };
      return { status: "ready", value: data };
    },
  });
  const confirmed = preview.confirmed;
  const status = !base ? readStatus : !valid ? "invalid" : preview.status;
  const message = !base ? readMessage : preview.message || "The VIKOR calculation failed.";
  const ready = valid && status === "ready" && confirmed?.v === v && sameBase(confirmed?.base, base)
    && (!weightLab || equalWeights(confirmed?.weights, canonicalVikorWeights(weights)));
  const display = preview.display;
  const clearSave = () => { request.current = null; setSaveMessage(""); setRestart(false); };
  const save = async () => {
    if (!ready || !name.trim() || saveLock.current || restart || saveMessage === "Scenario saved.") return;
    if (weightLab && (!weightLab.canSave || !confirmed.previewToken)) return;
    const payload = { targetModelId: base.modelId, scenarioName: name.trim(), scenarioDescription: description.trim(),
      experimentalLab: { version: weightLab ? 3 : 2, base, input: weightLab ? { v, weights: confirmed.weights } : { v },
        hash: confirmed.hash, previewToken: confirmed.previewToken } };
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
        try { await refreshPayload?.(); } catch { /* The server has already confirmed the save. */ }
      } else setSaveMessage("The save could not be confirmed. Retry the same request.");
    } catch { if (alive.current) setSaveMessage("The save could not be confirmed. Retry the same request."); }
    finally { saveLock.current = false; if (alive.current) setSaving(false); onSavingChange?.(false); }
  };
  return <>{children?.(preview.sliderProps)}<Stack spacing={1.5}>
    <Stack component="section" aria-label="Experimental result" aria-live="polite" spacing={1}
      sx={{ borderTop: "1px solid", borderColor: "divider", pt: 2 }}>
      <Typography variant="h6" component="h3">Experimental Result</Typography>
      {status === "loading" && !display && <Typography color="text.secondary">
        {preview.interacting ? "Release to confirm this setting." : "Waiting for a confirmed result."}
      </Typography>}
      {["error", "stale"].includes(status) && <Alert severity="error" action={<Button color="experimentalLab" onClick={() => {
        if (status === "stale") { setBase(null); refreshPayload?.(); }
        preview.retry(); setRevision((n) => n + 1);
      }}>{status === "stale" ? "Reload" : "Retry"}</Button>}>{message}</Alert>}
      {status === "invalid" && <Alert severity="warning">{weightLab ? "Enter a valid strategy and normalized weight vector."
        : "Enter a strategy coefficient between 0 and 1."}</Alert>}
      {display && <>
        {!ready && <Typography variant="body2" color="text.secondary">
          {preview.isLive ? `Live preview for v = ${String(display.v)}${weightLab ? " and the shown weights" : ""}. Saving requires confirmation.`
            : `Showing the last confirmed result for v = ${String(display.v)}${weightLab ? " and the previous weights" : ""}.`}
        </Typography>}
        <FinalResultRanking ranking={previewRows(display)} scale="unit" unitLabel="Score" decoration={makeRankingDecoration(previewRows(display), display.ranking.map((r) => r.rank))}
          label="Experimental result ranking" animate />
      </>}
    </Stack>
    {(!weightLab || weightLab.canSave) && <Stack component="section" aria-label="Save as a scenario" spacing={1.25} sx={{ borderTop: "1px solid", borderColor: "divider", pt: 2 }}>
      <Typography variant="h6" component="h3" color="experimentalLab.main">Save as a scenario</Typography>
      <TextField color="experimentalLab" size="small" label="Scenario name" value={name} disabled={saving} inputProps={{ maxLength: 120 }}
        onChange={(e) => { setName(e.target.value); clearSave(); }} />
      <TextField color="experimentalLab" size="small" label="Description" value={description} disabled={saving} multiline inputProps={{ maxLength: 320 }}
        onChange={(e) => { setDescription(e.target.value); clearSave(); }} />
      <Button color="experimentalLab" variant="outlined" startIcon={<SaveOutlinedIcon />} onClick={save} disabled={!ready || saving || restart || !name.trim() || saveMessage === "Scenario saved."}>
        {saving ? "Saving…" : "Save scenario"}
      </Button>
      {saveMessage && <Typography role="status">{saveMessage}</Typography>}
      {restart && <Button color="experimentalLab" onClick={() => { clearSave(); setRevision((n) => n + 1); }}>Start a new save request</Button>}
    </Stack>}
  </Stack></>;
}
