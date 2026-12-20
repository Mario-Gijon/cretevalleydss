import { useContext, useMemo, useState } from "react";
import { Alert, Box, Button, Slider, Stack, TextField, Typography } from "@mui/material";
import ScienceRoundedIcon from "@mui/icons-material/ScienceRounded";
import { AuthContext } from "../../../../../context/auth/auth.context";
import { FinishedIssueDialogContext } from "../../../context/finishedIssueDialog.context";
import { evaluateVikorAt, readVikorSensitivity } from "../logic/vikorSensitivity.js";
import VikorScenarioPreview from "./VikorScenarioPreview.jsx";
import ResultsChartCard from "./ResultsChartCard.jsx";

function VikorEditor({ contract, saveContext, onClose }) {
  const [saving, setSaving] = useState(false);
  const [v, setV] = useState(contract.v);
  const [input, setInput] = useState(String(contract.v));
  const valid = input.trim() !== "" && Number(input) === v && v >= 0 && v <= 1;
  const result = valid && !saveContext ? evaluateVikorAt(contract, v) : null;
  const setValue = (value) => { setV(value); setInput(String(value)); };
  const name = (id) => contract.lines.find((x) => x.id === id)?.name || id;
  return <Stack spacing={1.5}>
    <Alert severity="info">Experimental preview. The official execution remains unchanged.</Alert>
    <TextField color="experimentalLab" label="Strategy coefficient (v)" type="number" size="small" value={input}
      inputProps={{ min: 0, max: 1, step: "any" }} disabled={saving} sx={{ maxWidth: 260 }}
      onChange={(event) => { const raw = event.target.value; setInput(raw); const n = Number(raw);
        if (raw !== "" && Number.isFinite(n) && n >= 0 && n <= 1) setV(n); }}
      onBlur={() => setInput(String(v))} />
    <Slider color="experimentalLab" aria-label="Adjust strategy coefficient" min={0} max={1} step={.01}
      value={v} disabled={saving} onChange={(_, n) => setValue(n)} />
    <Stack direction="row" flexWrap="wrap" gap={1}>
      <Button color="experimentalLab" onClick={() => setValue(contract.v)} disabled={saving}>Reset to official v</Button>
      <Button color="experimentalLab" onClick={onClose} disabled={saving}>Close experimental preview</Button>
    </Stack>
    {saveContext ? <VikorScenarioPreview issueId={saveContext.issueId} attemptId={contract.attemptId}
      v={v} valid={valid} refreshPayload={saveContext.refreshPayload} showSnackbarAlert={saveContext.showSnackbarAlert}
      onSavingChange={setSaving} /> : <Box aria-live="polite">
      {!valid ? <Alert severity="warning">Enter a strategy coefficient between 0 and 1.</Alert>
        : result?.status === "no-discrimination" ? <Alert severity="info">Q does not distinguish the alternatives at this v.</Alert> : <>
          {result?.status === "shared-lead" && <Alert severity="info">The leading values are equal within display precision.</Alert>}
          {result?.flat && <Alert severity="info">The DSS flat-term extension applies. No normative compromise is certified.</Alert>}
          <Stack spacing={.5} sx={{ mt: 1 }}>
            {result?.groups?.flatMap((group, i) => group.map((row) => <Typography key={row.id} variant="body2"
              title={`Q ${String(row.q)}`}>{1 + result.groups.slice(0, i).reduce((n, g) => n + g.length, 0)}. {row.name} · Q {Number(row.q.toPrecision(8))}</Typography>))}
          </Stack>
          <Typography variant="caption" color="text.secondary">Ranks in this read-only preview use display precision.</Typography>
          {result?.compromise ? <Typography variant="body2">Reference conditions in this preview · C1 {result.compromise.c1 ? "passes" : "fails"}, C2 {result.compromise.c2 ? "passes" : "fails"}. Set: {result.compromise.ids.map(name).join(", ")}.</Typography>
            : <Typography variant="body2">A compromise set is not certified for this preview.</Typography>}
        </>}
    </Box>}
  </Stack>;
}

export default function VikorLabSection({ execution }) {
  const contract = useMemo(() => readVikorSensitivity(execution), [execution]);
  const account = useContext(AuthContext)?.value;
  const dialog = useContext(FinishedIssueDialogContext);
  const issue = dialog?.dialog?.payload?.issue;
  const [open, setOpen] = useState(false);
  if (!contract) return <Alert severity="info">Verified VIKOR sensitivity is unavailable.</Alert>;
  const saveContext = issue?.id && account?.id && account.id === issue.owner?.id
    ? { issueId: issue.id, refreshPayload: dialog?.lab?.refreshPayload, showSnackbarAlert: dialog?.lab?.showSnackbarAlert } : null;
  return <ResultsChartCard><Stack spacing={2} sx={{ minWidth: 0, width: "100%" }}>
    <Box>
      <Typography variant="h5" component="h2" color="experimentalLab.main">Experimental Lab</Typography>
      <Typography variant="body2" color="text.secondary">Explore the VIKOR strategy coefficient for the official base execution.</Typography>
    </Box>
    {!open ? <Button color="experimentalLab" variant="outlined" startIcon={<ScienceRoundedIcon />}
      aria-expanded={false} onClick={() => setOpen(true)} sx={{ alignSelf: "flex-start" }}>Open experimental VIKOR Lab</Button>
      : <VikorEditor key={contract.attemptId} contract={contract} saveContext={saveContext} onClose={() => setOpen(false)} />}
  </Stack></ResultsChartCard>;
}
