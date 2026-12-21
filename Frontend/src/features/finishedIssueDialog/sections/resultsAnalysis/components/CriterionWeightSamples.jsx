import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Alert, Button, CircularProgress, FormControl, InputLabel, MenuItem, Select, Stack, Typography } from "@mui/material";
import SampledSensitivityChart from "./SampledSensitivityChart.jsx";
import ResultsChartCard from "./ResultsChartCard.jsx";

const unit = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;
const tokenKeys = ["version", "stageResultId", "executionAttemptId", "modelId", "snapshotHash"];
const sameToken = (a, b) => a && b && tokenKeys.every((key) => a[key] === b[key]);

export default function CriterionWeightSamples({ issueId, facts, lines, refreshPayload, readSamples, spec }) {
  const parameter = spec?.fixedParameter;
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
    if (!issueId || !facts?.attemptId || !criterion || !parameter || !readSamples || !spec?.recordedField) return undefined;
    const cached = cache.current.get(criterion.id);
    if (cached) { setResult({ criterionId: criterion.id, entries: cached }); setStatus("ready"); return undefined; }
    let active = true;
    const controller = new AbortController();
    setResult(null); setStatus("loading");
    readSamples(issueId, { criterionId: criterion.id,
      executionAttemptId: facts.attemptId, snapshotHash: base.current?.snapshotHash }, controller.signal)
      .then((response) => {
        if (!active) return;
        const data = response?.data, ids = data?.alternativeIds;
        if (!response?.success || data?.version !== 1 || data.criterionId !== criterion.id || data[parameter.key] !== parameter.value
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
              && lines.every((line) => Number.isFinite(line[spec.recordedField])
                && Math.abs(s.scores[ids.indexOf(line.id)] - line[spec.recordedField]) <= 1e-10))
            : data.source !== "precomputed")) {
          setStatus(response?.status === 409 || response?.success ? "stale" : "error"); return;
        }
        const samples = [...data.samples];
        if (!samples.some((s) => s.weight === criterion.weight)) {
          samples.push({ weight: criterion.weight, scores: ids.map((id) => lines.find((l) => l.id === id)[spec.recordedField]) });
          samples.sort((a, b) => a.weight - b.weight);
        }
        const entries = samples.map((s) => ({ weights: [s.weight], scores: lines.map((line) => s.scores[ids.indexOf(line.id)]) }));
        base.current = data.base; setSource(data.source);
        cache.current.set(criterion.id, entries); setResult({ criterionId: criterion.id, entries }); setStatus("ready");
      }).catch(() => { if (active) setStatus("error"); });
    return () => { active = false; controller.abort(); };
  }, [issueId, facts, criterion, lines, retry, parameter, readSamples, spec]);
  if (!issueId || !facts?.attemptId || !criteria.length || !parameter || !readSamples || !spec?.recordedField) return null;
  const reload = () => {
    if (status === "stale") { refreshPayload?.(); return; }
    cache.current.delete(criterion.id);
    setRetry((n) => n + 1);
  };
  return <ResultsChartCard component="section" aria-label="Weight Sensitivity"
      title="Weight Sensitivity" description={"See how each alternative’s " + spec.metricName + " changes with the selected criterion’s weight. " + (spec.preference === "lower" ? "Lower" : "Higher") + " lines rank ahead."}
      info={{ details: "Other weights retain their relative proportions. The recorded " + parameter.key + " stays fixed. Tooltips show exact samples, not interpolated values." }}>
    <Stack spacing={1.5}>

      <FormControl color="secondary" size="small" sx={{ width: { xs: "100%", sm: 300 } }}>
        <InputLabel id={criterionLabel}>Criterion</InputLabel>
        <Select labelId={criterionLabel} label="Criterion" value={index} onChange={(e) => setIndex(Number(e.target.value))}>
          {criteria.map((c, i) => <MenuItem key={c.id} value={i}>{c.name}</MenuItem>)}
        </Select>
      </FormControl>
      {status === "ready" && result?.criterionId === criterion?.id && <SampledSensitivityChart key={criterion.id} alternatives={lines} entries={result.entries} sampled
        xLabel="Criterion weight" label={spec.chartLabel || spec.metricLabel + " by criterion weight"} valueLabel={spec.metricLabel} valueName={spec.metricName} />}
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
