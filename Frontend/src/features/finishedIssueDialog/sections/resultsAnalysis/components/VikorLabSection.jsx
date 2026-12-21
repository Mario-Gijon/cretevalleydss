import { useContext, useMemo, useState } from "react";
import { Alert, Box, Button, Slider, Stack, TextField, Typography } from "@mui/material";
import RestartAltRoundedIcon from "@mui/icons-material/RestartAltRounded";
import { AuthContext } from "../../../../../context/auth/auth.context";
import { FinishedIssueDialogContext } from "../../../context/finishedIssueDialog.context";
import { readVikorSensitivity } from "../logic/vikorSensitivity.js";
import VikorScenarioPreview from "./VikorScenarioPreview.jsx";
import ExperimentalLabPanel from "../../experimentalLab/ExperimentalLabPanel.jsx";
import FinalResultRanking from "../../dashboard/components/FinalResultRanking.jsx";
import { makeRankingDecoration } from "../../dashboard/logic/selectRankingDecoration.js";
import { readOnlyVikorSummary } from "../logic/vikorPreviewSummary.js";

function VikorEditor({ contract, execution, saveContext }) {
  const [saving, setSaving] = useState(false);
  const [v, setV] = useState(contract.v);
  const [input, setInput] = useState(String(contract.v));
  const valid = input.trim() !== "" && Number(input) === v && v >= 0 && v <= 1;
  const result = valid && !saveContext ? readOnlyVikorSummary(contract, execution, v) : null;
  const setValue = (value) => { setV(value); setInput(String(value)); };
  return <Stack spacing={2} sx={{ minWidth: 0, width: "100%" }}>
    <Stack component="section" aria-label="Inputs" spacing={1.5} sx={{ borderTop: "1px solid", borderColor: "divider", pt: 2 }}>
    <Typography variant="h6" component="h3">Inputs</Typography>
    <Typography variant="body2" color="text.secondary">Adjust the balance between overall and individual shortfalls. The official execution stays unchanged.</Typography>
    <TextField color="experimentalLab" label="Strategy coefficient (v)" type="number" size="small" value={input}
      inputProps={{ min: 0, max: 1, step: "any" }} disabled={saving} fullWidth
      onChange={(event) => { const raw = event.target.value; setInput(raw); const n = Number(raw);
        if (raw !== "" && Number.isFinite(n) && n >= 0 && n <= 1) setV(n); }}
      onBlur={() => setInput(String(v))} />
    <Slider color="experimentalLab" aria-label="Adjust strategy coefficient" min={0} max={1} step={.01}
      value={v} disabled={saving} onChange={(_, n) => setValue(n)} />
    <Stack direction="row" flexWrap="wrap" gap={1}>
      <Button color="experimentalLab" variant="outlined" startIcon={<RestartAltRoundedIcon />} onClick={() => setValue(contract.v)} disabled={saving}>Reset to official v</Button>
    </Stack>
    </Stack>
    {saveContext ? <VikorScenarioPreview issueId={saveContext.issueId} attemptId={contract.attemptId}
      v={v} valid={valid} refreshPayload={saveContext.refreshPayload} showSnackbarAlert={saveContext.showSnackbarAlert}
      onSavingChange={setSaving} /> : <Stack component="section" aria-label="Experimental result" spacing={1}
        sx={{ borderTop: "1px solid", borderColor: "divider", pt: 2 }}>
      <Typography variant="h6" component="h3">Experimental Result</Typography>
      <Box aria-live="polite">
      {!valid ? <Alert severity="warning">Enter a strategy coefficient between 0 and 1.</Alert>
        : result?.ranking ? <>
          <Typography variant="body2" color="text.secondary">{result.official ? "Recorded result" : "Read-only estimate from saved shortfalls"}. Scores are 1 − Q, so higher scores rank ahead.</Typography>
          <FinalResultRanking ranking={result.ranking} decoration={makeRankingDecoration(result.ranking, result.ranking.map((r) => r.position))} label="Experimental result ranking" />
          {result.official && <Typography variant="caption" color="text.secondary">The recorded ranks use full precision.</Typography>}
        </> : <Alert severity="info">The saved values are too close or incomplete to establish exact ranks at this setting.</Alert>}
      </Box>
    </Stack>}
  </Stack>;
}

export default function VikorLabSection({ execution }) {
  const contract = useMemo(() => readVikorSensitivity(execution), [execution]);
  const account = useContext(AuthContext)?.value;
  const dialog = useContext(FinishedIssueDialogContext);
  const issue = dialog?.dialog?.payload?.issue;
  if (!contract) return <Alert severity="info">Verified VIKOR sensitivity is unavailable.</Alert>;
  const saveContext = issue?.id && account?.id && account.id === issue.owner?.id
    ? { issueId: issue.id, refreshPayload: dialog?.lab?.refreshPayload, showSnackbarAlert: dialog?.lab?.showSnackbarAlert } : null;
  return <ExperimentalLabPanel>
    <VikorEditor key={contract.attemptId} contract={contract} execution={execution} saveContext={saveContext} />
  </ExperimentalLabPanel>;
}
