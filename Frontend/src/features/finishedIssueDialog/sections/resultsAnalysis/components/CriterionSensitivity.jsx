import { useEffect, useId, useRef, useState } from "react";
import { Alert, Box, Button, CircularProgress, FormControl, InputLabel, MenuItem, Select, Stack, Typography } from "@mui/material";
import { experimentalLabClient } from "../../../../../services/experimentalLab.service.js";
import { previewCriterionWeights, readSensitivityContract, validSensitivityEntry } from "../logic/sensitivityWeights.js";
import SensitivityChart from "./SensitivityChart.jsx";
import ResultsChartCard from "./ResultsChartCard.jsx";

const sameToken = (a, b) => ["version", "stageResultId", "executionAttemptId", "modelId", "snapshotHash"].every((key) => a?.[key] === b?.[key]);

export default function CriterionSensitivity({ context, labData }) {
  const criterionLabel = useId();
  const [contract, setContract] = useState(null);
  const [index, setIndex] = useState(0);
  const [samples, setSamples] = useState([]);
  const [status, setStatus] = useState("loading");
  const [attempt, setAttempt] = useState(0);
  const [sampleAttempt, setSampleAttempt] = useState(0);
  const cache = useRef(new Map());

  useEffect(() => {
    let current = true;
    const load = labData && attempt === 0 ? Promise.resolve({ success: true, data: labData }) : experimentalLabClient.read(context.issueId);
    load.then((response) => {
      if (!current) return;
      const parsed = response?.success && readSensitivityContract(response.data, context);
      if (!parsed) { setStatus("error"); return; }
      cache.current.clear(); setContract(parsed); setIndex(0);
    }).catch(() => { if (current) setStatus("error"); });
    return () => { current = false; };
  }, [context, labData, attempt]);

  useEffect(() => {
    if (!contract) return;
    let current = true;
    const criterionId = contract.criterionIds[index];
    const cached = cache.current.get(criterionId);
    if (cached) { setSamples(cached.entries); setStatus(cached.status); return; }
    setSamples([contract.base]); setStatus("loading");
    experimentalLabClient.sensitivity(context.issueId, contract.token, criterionId).then((response) => {
      if (!current) return;
      const data = response?.data;
      if (!response?.success || data?.version !== 1 || !sameToken(data.base, contract.token)
        || !Array.isArray(data.entries) || !Array.isArray(data.samples)) {
        setStatus(response?.status === 409 ? "stale" : "error"); return;
      }
      const valid = data.entries.filter((entry) => {
        if (!validSensitivityEntry(entry, contract.count)) return false;
        const expected = previewCriterionWeights(contract.base.weights, index, entry.weights[index]);
        return expected && expected.every((w, i) => Math.abs(w - entry.weights[i]) <= 1e-10);
      });
      const entries = [...new Map([contract.base, ...valid].map((e) => [e.hash, e])).values()];
      const complete = data.samples.every((s) => s.status === "ready" && entries.some((e) => e.hash === s.hash));
      const next = { entries, status: complete ? "ready" : "partial" };
      cache.current.set(criterionId, next); setSamples(entries); setStatus(next.status);
    }).catch(() => { if (current) setStatus("error"); });
    return () => { current = false; };
  }, [contract, index, context.issueId, sampleAttempt]);

  const retry = () => {
    if (status === "stale" || !contract) { setContract(null); setStatus("loading"); setAttempt((n) => n + 1); }
    else { cache.current.delete(contract.criterionIds[index]); setSampleAttempt((n) => n + 1); }
  };
  return <ResultsChartCard component="section" aria-label="Weight Sensitivity">
    <Stack spacing={1.5}>
      <Typography component="h3" variant="h6">Weight Sensitivity</Typography>
      <Typography variant="body2" color="text.secondary">Explore how TOPSIS C changes as one criterion weight varies. Other weights retain their relative proportions. Each line represents an alternative. Straight segments guide the eye between exact samples. Values between samples have not been calculated. Tooltips show exact samples only. The official result stays unchanged.</Typography>
      {contract && <>
        <FormControl color="secondary" size="small" sx={{ width: { xs: "100%", sm: 300 } }}>
          <InputLabel id={criterionLabel}>Criterion</InputLabel>
          <Select labelId={criterionLabel} label="Criterion" value={index} onChange={(event) => { setIndex(Number(event.target.value)); }}>
            {contract.criteria.map((name, i) => <MenuItem key={contract.criterionIds[i]} value={i}>{name}</MenuItem>)}
          </Select>
        </FormControl>
        {samples.length > 0 && <SensitivityChart contract={contract} entries={samples} index={index} />}
      </>}
      <Box aria-live="polite">
        {status === "loading" && <Stack direction="row" gap={1} alignItems="center"><CircularProgress size={18} /><Typography>Loading sensitivity samples…</Typography></Stack>}
        {["error", "stale", "partial"].includes(status) && <Alert severity={status === "partial" ? "info" : "warning"} action={<Button color="secondary" onClick={retry}>Retry</Button>}>
          {status === "stale" ? "The official execution changed. Reload sensitivity." : status === "partial" ? "Some samples are unavailable or cannot be redistributed." : "Sensitivity is unavailable for this execution."}
        </Alert>}
      </Box>
    </Stack>
  </ResultsChartCard>;
}
