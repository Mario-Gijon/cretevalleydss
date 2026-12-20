import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Box, Button, CircularProgress, FormControl, InputLabel, MenuItem, Select, Slider, Stack, Typography } from "@mui/material";
import { AnalyticalGraph } from "../../../../../components/analyticalGraphs";
import { experimentalLabClient } from "../../../../../services/experimentalLab.service.js";
import { criterionSamples, previewCriterionWeights, readSensitivityContract, validSensitivityEntry } from "../logic/sensitivityWeights.js";

const number = (value) => Number(value.toPrecision(8)).toString();
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function SampledSensitivity({ contract, index }) {
  const samples = criterionSamples(contract, index);
  const weights = [...new Set(samples.map((entry) => entry.weights[index]))];
  if (weights.length < 2) return null;
  const byWeight = new Map(samples.map((entry) => [entry.weights[index], entry]));
  const visualization = {
    key: "topsis-weight-samples", type: "scatter", title: "Sampled weight results",
    xAxis: { label: "Criterion weight" }, yAxis: { label: "Relative closeness (C)" },
    data: { series: contract.alternatives.map((name, i) => ({
      key: contract.alternativeIds[i], label: name,
      points: weights.map((weight) => ({ x: weight, y: byWeight.get(weight).scores[i], label: name })),
    })) },
  };
  return <Box sx={{ minWidth: 0 }}>
    <Typography variant="body2" color="text.secondary">Each point is an exact sampled result. The points do not locate an exact crossing.</Typography>
    <AnalyticalGraph visualization={visualization} chartHeight={{ xs: 260, sm: 320 }} />
  </Box>;
}

const tableSx = { borderCollapse: "collapse", width: "100%", "& th, & td": { textAlign: "left", p: 0.75, borderBottom: "1px solid", borderColor: "divider", overflowWrap: "anywhere" } };

function SensitivityEditor({ context, onClose }) {
  const [contract, setContract] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [index, setIndex] = useState(0);
  const [weight, setWeight] = useState(null);
  const [result, setResult] = useState(null);
  const [status, setStatus] = useState("idle");
  const [info, setInfo] = useState(false);
  const sequence = useRef(0);
  const timer = useRef(null);
  const heading = useRef(null);
  const openedContext = useRef(context);
  const invalidate = useCallback(() => { sequence.current++; clearTimeout(timer.current); }, []);

  useEffect(() => {
    let current = true;
    setLoadError(null);
    experimentalLabClient.read(context.issueId).then((response) => {
      if (!current) return;
      const parsed = response.success && readSensitivityContract(response.data, openedContext.current);
      if (!parsed) { setLoadError("Sensitivity is unavailable for this execution."); return; }
      setContract(parsed);
      setWeight(parsed.base.weights[0]);
      setResult(parsed.base);
      setStatus("ready");
    }).catch(() => { if (current) setLoadError("Unable to load sensitivity."); });
    return () => { current = false; invalidate(); };
  }, [context.issueId, loadAttempt, invalidate]);

  useEffect(() => { heading.current?.focus(); }, []);

  const reset = (nextIndex = index) => {
    invalidate();
    setIndex(nextIndex);
    setWeight(contract.base.weights[nextIndex]);
    setResult(contract.base);
    setStatus("ready");
  };
  const calculate = async (value, requestIndex, ticket) => {
    try {
      for (let attempt = 0; attempt < 4; attempt++) {
        const response = await experimentalLabClient.run(context.issueId, contract.token, {
          criterionId: contract.criterionIds[requestIndex], weight: value,
        });
        if (sequence.current !== ticket) return;
        if (!response.success) {
          setStatus(response.status === 409 ? "stale" : "error");
          return;
        }
        if (response.data?.status === "ready" && validSensitivityEntry(response.data.entry, contract.count)) {
          setResult(response.data.entry); setStatus("ready"); return;
        }
        if (response.data?.status !== "pending") { setStatus("error"); return; }
        setStatus("pending");
        await delay(800 * (attempt + 1));
        if (sequence.current !== ticket) return;
      }
    } catch { if (sequence.current === ticket) setStatus("error"); }
  };
  const changeWeight = (value) => {
    if (typeof value !== "number") return;
    invalidate();
    setWeight(value); setResult(null);
    if (value === contract.base.weights[index]) { setResult(contract.base); setStatus("ready"); return; }
    if (!previewCriterionWeights(contract.base.weights, index, value)) { setStatus("invalid"); return; }
    setStatus("loading");
    const ticket = sequence.current;
    timer.current = setTimeout(() => calculate(value, index, ticket), 250);
  };
  const preview = contract && weight !== null ? previewCriterionWeights(contract.base.weights, index, weight) : null;

  return <Box sx={{ mt: 2, p: { xs: 1, sm: 2 }, border: "1px solid", borderColor: "divider", borderRadius: 2, minWidth: 0 }}>
    <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1} flexWrap="wrap">
      <Typography component="h4" variant="h6" ref={heading} tabIndex={-1}>Criterion weight sensitivity</Typography>
      <Button color="secondary" onClick={onClose}>Close sensitivity</Button>
    </Stack>
    {!contract && !loadError && <Stack direction="row" spacing={1} alignItems="center" role="status"><CircularProgress size={18} /><Typography>Loading sensitivity…</Typography></Stack>}
    {loadError && <Alert severity="warning" action={<Button onClick={() => setLoadAttempt((n) => n + 1)}>Retry</Button>}>{loadError}</Alert>}
    {contract && <Stack spacing={1.5}>
      <Button color="secondary" aria-expanded={info} onClick={() => setInfo(!info)} sx={{ alignSelf: "flex-start" }}>Info</Button>
      {info && <Typography variant="body2">Change one criterion&apos;s weight. The remaining weights are redistributed proportionally to their base values. Results are calculated by the model for the selected weight. Sampled points do not identify exact crossing thresholds.</Typography>}
      {info && preview && <Box>
        <Typography variant="subtitle2">Simulated weights</Typography>
        <Box component="table" aria-label="Simulated weights" sx={tableSx}><thead><tr><th>Criterion</th><th>Weight</th></tr></thead>
          <tbody>{contract.criteria.map((name, i) => <tr key={contract.criterionIds[i]}><th scope="row">{name}</th><td>{number(result?.weights?.[i] ?? preview[i])}</td></tr>)}</tbody>
        </Box>
      </Box>}
      <FormControl color="secondary" size="small" sx={{ width: { xs: "100%", sm: 300 }, maxWidth: "100%" }}>
        <InputLabel id="sensitivity-criterion-label">Criterion</InputLabel>
        <Select labelId="sensitivity-criterion-label" label="Criterion" value={index} onChange={(event) => reset(Number(event.target.value))}>
          {contract.criteria.map((name, i) => <MenuItem key={contract.criterionIds[i]} value={i}>{name}</MenuItem>)}
        </Select>
      </FormControl>
      <Box sx={{ px: 1 }}>
        <Typography id="sensitivity-weight-label">Simulated weight · {number(weight)}</Typography>
        <Slider color="secondary" aria-labelledby="sensitivity-weight-label" min={0} max={1} step={0.01} value={weight} onChange={(_, value) => changeWeight(value)} valueLabelDisplay="auto" />
      </Box>
      <Button color="secondary" variant="outlined" onClick={() => reset()} sx={{ alignSelf: "flex-start" }}>Reset to base</Button>
      <Box aria-live="polite">
        {status === "loading" && <Typography>Calculating the selected weight…</Typography>}
        {status === "pending" && <Alert severity="info" action={<Button onClick={() => { invalidate(); setStatus("loading"); calculate(weight, index, sequence.current); }}>Retry</Button>}>Calculation pending.</Alert>}
        {status === "invalid" && <Alert severity="warning">The remaining weight cannot be redistributed proportionally. Choose weight 1 or reset to base.</Alert>}
        {["error", "stale"].includes(status) && <Alert severity="error" action={<Button onClick={() => {
          if (status === "stale") { invalidate(); setContract(null); setLoadAttempt((n) => n + 1); }
          else { invalidate(); setStatus("loading"); calculate(weight, index, sequence.current); }
        }}>Retry</Button>}>{status === "stale" ? "The base changed. Reload sensitivity." : "Unable to calculate this weight."}</Alert>}
        {status === "ready" && result && <Box>
          {!result.discriminates && <Typography variant="body2">The model does not distinguish the alternatives for these weights.</Typography>}
          <Typography variant="subtitle2">Ranking for selected weights</Typography>
          <Box component="table" aria-label="Ranking for selected weights" sx={tableSx}>
            <thead><tr><th>Rank</th><th>Alternative</th><th>Closeness (C)</th></tr></thead>
            <tbody>{result.ranking.map((i) => <tr key={contract.alternativeIds[i]}><td>{result.ranks[i]}</td><th scope="row">{contract.alternatives[i]}</th><td>{number(result.scores[i])}</td></tr>)}</tbody>
          </Box>
        </Box>}
      </Box>
      <SampledSensitivity contract={contract} index={index} />
    </Stack>}
  </Box>;
}

export default function CriterionSensitivity({ context }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  return <Box sx={{ minWidth: 0 }}>
    <Button color="secondary" ref={trigger} aria-expanded={open} onClick={() => open ? close() : setOpen(true)}>
      {open ? "Hide sensitivity" : "Explore weight sensitivity"}
    </Button>
    {open && <SensitivityEditor context={context} onClose={close} />}
  </Box>;
}
