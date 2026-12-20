import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Button, CircularProgress, FormControl, InputLabel, MenuItem, Select, Slider, Stack, Typography } from "@mui/material";
import { experimentalLabClient } from "../../../../../services/experimentalLab.service.js";
import { criterionSamples, previewCriterionWeights, readSensitivityContract, validSensitivityEntry } from "../logic/sensitivityWeights.js";
import SensitivityChart from "./SensitivityChart.jsx";

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const tableSx = { borderCollapse: "collapse", width: "100%", "& th, & td": { textAlign: "left", p: 0.75, borderBottom: "1px solid", borderColor: "divider", overflowWrap: "anywhere" } };
const matches = (entry, weights) => weights && entry.weights.length === weights.length
  && weights.every((weight, i) => Math.abs(weight - entry.weights[i]) <= 1e-10);

export default function CriterionSensitivity({ context, labData }) {
  const [contract, setContract] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [index, setIndex] = useState(0);
  const [weight, setWeight] = useState(null);
  const [result, setResult] = useState(null);
  const [status, setStatus] = useState("loading");
  const [info, setInfo] = useState(false);
  const [session, setSession] = useState({});
  const sequence = useRef(0);
  const timer = useRef(null);
  const openedContext = useRef(context);
  const invalidate = useCallback(() => { sequence.current++; clearTimeout(timer.current); }, []);

  useEffect(() => {
    let current = true;
    setLoadError(null);
    const load = labData && loadAttempt === 0 ? Promise.resolve({ success: true, data: labData }) : experimentalLabClient.read(context.issueId);
    load.then((response) => {
      if (!current) return;
      const parsed = response?.success && readSensitivityContract(response.data, openedContext.current);
      if (!parsed) { setLoadError("Sensitivity is unavailable for this execution."); setStatus("error"); return; }
      setContract(parsed);
      setIndex(0); setWeight(parsed.base.weights[0]); setResult(parsed.base); setStatus("ready");
      setSession({});
    }).catch(() => { if (current) { setLoadError("Unable to load sensitivity."); setStatus("error"); } });
    return () => { current = false; invalidate(); };
  }, [context.issueId, labData, loadAttempt, invalidate]);

  const samples = useMemo(() => {
    if (!contract) return [];
    const byWeight = new Map([[contract.base.weights[index], contract.base]]);
    criterionSamples(contract, index).forEach((entry) => byWeight.set(entry.weights[index], entry));
    (session[index] || []).forEach((entry) => byWeight.set(entry.weights[index], entry));
    return [...byWeight.values()].sort((a, b) => a.weights[index] - b.weights[index]);
  }, [contract, index, session]);

  const reset = (nextIndex = index) => {
    invalidate();
    setIndex(nextIndex); setWeight(contract.base.weights[nextIndex]); setResult(contract.base); setStatus("ready");
  };
  const calculate = async (value, requestIndex, ticket) => {
    const expected = previewCriterionWeights(contract.base.weights, requestIndex, value);
    try {
      for (let attempt = 0; attempt < 4; attempt++) {
        const response = await experimentalLabClient.run(context.issueId, contract.token, {
          criterionId: contract.criterionIds[requestIndex], weight: value,
        });
        if (sequence.current !== ticket) return;
        if (!response?.success) { setStatus(response?.status === 409 ? "stale" : "error"); return; }
        const entry = response.data?.entry;
        if (response.data?.status === "ready") {
          if (!validSensitivityEntry(entry, contract.count) || !matches(entry, expected)) { setStatus("error"); return; }
          setResult(entry); setStatus("ready");
          setSession((previous) => ({ ...previous, [requestIndex]: [
            ...(previous[requestIndex] || []).filter((item) => item.weights[requestIndex] !== entry.weights[requestIndex]), entry,
          ] }));
          return;
        }
        if (response.data?.status !== "pending") { setStatus("error"); return; }
        setStatus("pending");
        if (attempt < 3) await delay(800 * (attempt + 1));
        if (sequence.current !== ticket) return;
      }
    } catch { if (sequence.current === ticket) setStatus("error"); }
  };
  const changeWeight = (value) => {
    if (typeof value !== "number" || !contract) return;
    invalidate(); setWeight(value); setResult(null);
    const preview = previewCriterionWeights(contract.base.weights, index, value);
    if (!preview) { setStatus("invalid"); return; }
    const cached = samples.find((entry) => entry.weights[index] === value);
    if (cached) { setResult(cached); setStatus("ready"); return; }
    setStatus("loading");
    const ticket = sequence.current;
    timer.current = setTimeout(() => calculate(value, index, ticket), 250);
  };
  const preview = contract && weight !== null ? previewCriterionWeights(contract.base.weights, index, weight) : null;

  return <Box component="section" aria-label="Weight Sensitivity" sx={{ mt: 2, p: { xs: 1.5, sm: 2 }, border: "1px solid", borderColor: "divider", borderRadius: 2, minWidth: 0 }}>
    <Stack spacing={1.5}>
      <Typography component="h3" variant="h6">Weight Sensitivity</Typography>
      <Typography variant="body2" color="text.secondary">Change one criterion to calculate its effect on TOPSIS C. Other weights retain their relative proportions. The official result stays unchanged.</Typography>
      {status === "loading" && !contract && <Stack direction="row" spacing={1} alignItems="center" role="status"><CircularProgress size={18} /><Typography>Loading sensitivity…</Typography></Stack>}
      {loadError && <Alert severity="warning" action={<Button color="secondary" onClick={() => setLoadAttempt((n) => n + 1)}>Retry</Button>}>{loadError}</Alert>}
      {contract && <>
        <FormControl color="secondary" size="small" sx={{ width: { xs: "100%", sm: 300 } }}>
          <InputLabel id="sensitivity-criterion-label">Criterion</InputLabel>
          <Select labelId="sensitivity-criterion-label" label="Criterion" value={index} onChange={(event) => reset(Number(event.target.value))}>
            {contract.criteria.map((name, i) => <MenuItem key={contract.criterionIds[i]} value={i}>{name}</MenuItem>)}
          </Select>
        </FormControl>
        <Box sx={{ px: 1 }}>
          <Typography id="sensitivity-weight-label">Simulated weight · {weight}</Typography>
          <Slider color="secondary" aria-labelledby="sensitivity-weight-label" min={0} max={1} step={0.01} value={weight}
            onChange={(_, value) => changeWeight(value)} valueLabelDisplay="auto" />
        </Box>
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Button color="secondary" aria-expanded={info} onClick={() => setInfo(!info)}>Info</Button>
          <Button color="secondary" variant="outlined" onClick={() => reset()}>Reset to base</Button>
        </Stack>
        {info && <Box>
          <Typography variant="body2">The selected weight is changed and the remaining weights are redistributed proportionally. Only calculated points are results. Segments are visual guides.</Typography>
          {preview && <Box component="table" aria-label="Simulated weights" sx={tableSx}>
            <thead><tr><th scope="col">Criterion</th><th scope="col">Base weight</th><th scope="col">Simulated weight</th></tr></thead>
            <tbody>{contract.criteria.map((name, i) => <tr key={contract.criterionIds[i]}><th scope="row">{name}</th>
              <td>{contract.base.weights[i]}</td><td>{preview[i]}</td></tr>)}</tbody>
          </Box>}
        </Box>}
        <Box aria-live="polite">
          {status === "loading" && <Typography>Calculating the selected weight…</Typography>}
          {status === "pending" && <Alert severity="info" action={<Button color="secondary" onClick={() => { invalidate(); setStatus("loading"); calculate(weight, index, sequence.current); }}>Retry</Button>}>Calculation pending.</Alert>}
          {status === "invalid" && <Alert severity="warning">The remaining weight cannot be redistributed proportionally. Choose weight 1 or reset to base.</Alert>}
          {["error", "stale"].includes(status) && <Alert severity="error" action={<Button color="secondary" onClick={() => {
            invalidate();
            if (status === "stale") { setContract(null); setStatus("loading"); setLoadAttempt((n) => n + 1); }
            else { setStatus("loading"); calculate(weight, index, sequence.current); }
          }}>Retry</Button>}>{status === "stale" ? "The base changed. Reload sensitivity." : "Unable to calculate this weight."}</Alert>}
          {status === "ready" && result && <Box>
            {!result.discriminates && <Typography variant="body2">The model does not distinguish the alternatives for these weights.</Typography>}
            <Typography variant="subtitle2">Ranking for selected weights</Typography>
            <Box component="table" aria-label="Ranking for selected weights" sx={tableSx}>
              <thead><tr><th scope="col">Rank</th><th scope="col">Alternative</th><th scope="col">Closeness (C)</th></tr></thead>
              <tbody>{result.ranking.map((i) => <tr key={contract.alternativeIds[i]}><td>{result.ranks[i]}</td><th scope="row">{contract.alternatives[i]}</th><td>{result.scores[i]}</td></tr>)}</tbody>
            </Box>
          </Box>}
        </Box>
        <SensitivityChart key={index} contract={contract} entries={samples} index={index} />
      </>}
    </Stack>
  </Box>;
}
