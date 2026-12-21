import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Alert, Button, CircularProgress, FormControl, InputLabel, MenuItem, Select, Stack, Typography } from "@mui/material";
import { vikorStrategyClient } from "../../../../../services/experimentalLab.service.js";
import SampledSensitivityChart from "./SampledSensitivityChart.jsx";
import ResultsChartCard from "./ResultsChartCard.jsx";

const unit = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;
const tokenKeys = ["version", "stageResultId", "executionAttemptId", "modelId", "snapshotHash"];
const sameToken = (a, b) => a && b && tokenKeys.every((key) => a[key] === b[key]);

export default function VikorWeightSensitivity({ issueId, facts, lines, refreshPayload }) {
  const criterionLabel = useId();
  const criteria = useMemo(() => Array.isArray(facts?.criteria) && facts.criteria.every((c) =>
    typeof c?.id === "string" && typeof c.name === "string" && unit(c.weight))
    && new Set(facts.criteria.map((c) => c.id)).size === facts.criteria.length
    && Math.abs(facts.criteria.reduce((sum, c) => sum + c.weight, 0) - 1) <= 1e-12
    ? facts.criteria.filter((c) => facts.criteria.some((other) => other.id !== c.id && other.weight > 0)) : [], [facts]);
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState(null);
  const [status, setStatus] = useState("loading");
  const [source, setSource] = useState(null);
  const [retry, setRetry] = useState(0);
  const cache = useRef(new Map());
  const base = useRef(null);
  const criterion = criteria[index];
  useEffect(() => {
    if (!issueId || !facts?.attemptId || !criterion) return undefined;
    const cached = cache.current.get(criterion.id);
    if (cached) { setResult({ criterionId: criterion.id, entries: cached }); setStatus("ready"); return undefined; }
    let active = true;
    const controller = new AbortController();
    setResult(null); setStatus("loading");
    vikorStrategyClient.weightSensitivity(issueId, { criterionId: criterion.id,
      executionAttemptId: facts.attemptId, snapshotHash: base.current?.snapshotHash }, controller.signal)
      .then((response) => {
        if (!active) return;
        const data = response?.data, ids = data?.alternativeIds;
        if (!response?.success || data?.version !== 1 || data.criterionId !== criterion.id || data.v !== facts.v
          || data.base?.version !== 1 || !tokenKeys.slice(1).every((key) => typeof data.base?.[key] === "string" && data.base[key])
          || !/^[a-f\d]{64}$/.test(data.base.snapshotHash) || data.base.executionAttemptId !== facts.attemptId
          || (base.current && !sameToken(base.current, data.base))
          || !Array.isArray(ids) || ids.length !== lines.length || new Set(ids).size !== ids.length
          || !lines.every((line) => ids.includes(line.id)) || !Array.isArray(data.samples)
          || (data.source === "precomputed" ? data.samples.length !== 101 : data.samples.length < 11 || data.samples.length > 12)
          || data.samples.some((s, i) => !unit(s?.weight) || (i > 0 && s.weight <= data.samples[i - 1].weight)
            || !Array.isArray(s.scores) || s.scores.length !== ids.length || !s.scores.every(unit))
          || (data.samples.some((s) => s.weight === criterion.weight)
            ? !data.samples.some((s) => s.weight === criterion.weight
              && lines.every((line) => Math.abs(s.scores[ids.indexOf(line.id)] - line.q) <= 1e-10))
            : data.source !== "precomputed")) {
          setStatus(response?.status === 409 || response?.success ? "stale" : "error"); return;
        }
        const samples = [...data.samples];
        if (!samples.some((s) => s.weight === criterion.weight)) {
          samples.push({ weight: criterion.weight, scores: ids.map((id) => lines.find((l) => l.id === id).q) });
          samples.sort((a, b) => a.weight - b.weight);
        }
        const entries = samples.map((s) => ({ weights: [s.weight], scores: lines.map((line) => s.scores[ids.indexOf(line.id)]) }));
        base.current = data.base; setSource(data.source);
        cache.current.set(criterion.id, entries); setResult({ criterionId: criterion.id, entries }); setStatus("ready");
      }).catch(() => { if (active) setStatus("error"); });
    return () => { active = false; controller.abort(); };
  }, [issueId, facts, criterion, lines, retry]);
  if (!issueId || !facts?.attemptId || !criteria.length) return null;
  const reload = () => {
    if (status === "stale") { refreshPayload?.(); return; }
    cache.current.delete(criterion.id);
    setRetry((n) => n + 1);
  };
  return <ResultsChartCard component="section" aria-label="VIKOR Weight Sensitivity">
    <Stack spacing={1.5}>
      <Typography component="h3" variant="h6">Weight Sensitivity</Typography>
      <Typography variant="body2" color="text.secondary">Each line shows an alternative&apos;s Q as the selected criterion becomes more or less important. The other weights keep their relative proportions, and the recorded balance between overall and individual shortfalls stays fixed. Lower Q ranks ahead. Compare the sampled points to see how sensitive the ranking is to this weight. Lines connect samples for readability and do not show calculated values between them.</Typography>
      <FormControl color="secondary" size="small" sx={{ width: { xs: "100%", sm: 300 } }}>
        <InputLabel id={criterionLabel}>Criterion</InputLabel>
        <Select labelId={criterionLabel} label="Criterion" value={index} onChange={(e) => setIndex(Number(e.target.value))}>
          {criteria.map((c, i) => <MenuItem key={c.id} value={i}>{c.name}</MenuItem>)}
        </Select>
      </FormControl>
      {status === "ready" && result?.criterionId === criterion?.id && <SampledSensitivityChart key={criterion.id} alternatives={lines} entries={result.entries} sampled
        xLabel="Criterion weight" label="Calculated VIKOR Q by criterion weight" valueLabel="VIKOR index (Q)" valueName="Q" />}
      {status === "ready" && source === "legacy" && <Typography variant="caption" color="text.secondary">
        No stored grid was available. These samples were calculated on demand.
      </Typography>}
      <Stack aria-live="polite">
        {status === "loading" && <Stack direction="row" gap={1} alignItems="center"><CircularProgress size={18} /><Typography>Loading sensitivity samples…</Typography></Stack>}
        {["error", "stale"].includes(status) && <Alert severity="warning" action={<Button color="secondary" onClick={reload}>{status === "stale" ? "Reload" : "Retry"}</Button>}>
          {status === "stale" ? "The official execution changed. Reload the issue to inspect its current sensitivity." : "Weight sensitivity is unavailable."}
        </Alert>}
      </Stack>
    </Stack>
  </ResultsChartCard>;
}
