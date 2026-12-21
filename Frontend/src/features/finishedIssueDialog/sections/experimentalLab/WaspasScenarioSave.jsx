import { useContext, useEffect, useRef, useState } from "react";
import { Alert, Button, Stack, TextField, Typography } from "@mui/material";
import SaveOutlinedIcon from "@mui/icons-material/SaveOutlined";
import { AuthContext } from "../../../../context/auth/auth.context";
import { waspasExperimentClient } from "../../../../services/experimentalLab.service.js";

function requestId() {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  if (typeof globalThis.crypto?.getRandomValues !== "function") return null;
  const b = globalThis.crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export default function WaspasScenarioSave({ issue, base, input, confirmed, onSavingChange, onConfirmationExpired, refreshPayload, showSnackbarAlert }) {
  const account = useContext(AuthContext)?.value;
  const [name, setName] = useState(""), [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false), [message, setMessage] = useState(""), [restart, setRestart] = useState(false);
  const [savedFingerprint, setSavedFingerprint] = useState(null);
  const request = useRef(null), lock = useRef(false);
  const inputKey = JSON.stringify([base, input]);
  const fingerprint = JSON.stringify([base.modelId, name.trim(), description.trim(), inputKey, confirmed?.hash]);
  useEffect(() => { setMessage(""); setRestart(false); }, [inputKey]);
  if (!account?.id || account.id !== issue?.owner?.id) return null;
  const changed = () => { request.current = null; setMessage(""); setRestart(false); };
  const save = async () => {
    if (lock.current || !name.trim() || !confirmed?.confirmationToken || !confirmed.hash || restart) return;
    const body = { targetModelId: base.modelId, scenarioName: name.trim(), scenarioDescription: description.trim(),
      waspasScenario: { version: 1, base, input, hash: confirmed.hash, confirmationToken: confirmed.confirmationToken } };
    if (request.current?.fingerprint !== fingerprint) {
      const id = requestId();
      if (!id) { setMessage("A secure request ID could not be generated."); return; }
      request.current = { id, fingerprint };
    }
    lock.current = true; setSaving(true); onSavingChange?.(true); setMessage("");
    try {
      const response = await waspasExperimentClient.save(issue.id, { ...body, waspasScenario: {
        ...body.waspasScenario, requestId: request.current.id } });
      if (!response?.success) {
        setMessage(response?.message || "The scenario could not be saved.");
        if (["LAB_PREVIEW_STALE", "LAB_BASE_STALE"].includes(response?.error?.code)) onConfirmationExpired?.();
        setRestart(response?.error?.code === "LAB_SCENARIO_RESTART");
      } else if (response.data?.status === "pending") setMessage("Save is pending. Retry the same request.");
      else if (response.data?.scenarioId) {
        setSavedFingerprint(fingerprint);
        setMessage("Scenario saved."); showSnackbarAlert?.("Scenario saved.", "success");
        try { await refreshPayload?.(); } catch { setMessage("Scenario saved. Refresh the issue to view it."); }
      } else setMessage("The save could not be confirmed. Retry the same request.");
    } catch { setMessage("The save could not be confirmed. Retry the same request."); }
    finally { lock.current = false; setSaving(false); onSavingChange?.(false); }
  };
  return <Stack component="section" aria-label="Save as a scenario" spacing={1.25} sx={{ borderTop: 1, borderColor: "divider", pt: 2 }}>
    <Typography variant="h6" component="h3">Save as a scenario</Typography>
    <TextField color="experimentalLab" label="Scenario name" value={name} disabled={saving} inputProps={{ maxLength: 120 }}
      onChange={e => { setName(e.target.value); changed(); }} />
    <TextField color="experimentalLab" label="Description" value={description} disabled={saving} multiline inputProps={{ maxLength: 320 }}
      onChange={e => { setDescription(e.target.value); changed(); }} />
    <Button color="experimentalLab" variant="outlined" startIcon={<SaveOutlinedIcon />} onClick={save}
      disabled={saving || restart || !name.trim() || !confirmed?.confirmationToken || savedFingerprint === fingerprint}>
      {saving ? "Saving…" : "Save scenario"}</Button>
    {message && <Alert severity={message === "Scenario saved." ? "success" : "info"}>{message}</Alert>}
    {restart && <Button color="experimentalLab" onClick={changed}>Start a new save request</Button>}
  </Stack>;
}
