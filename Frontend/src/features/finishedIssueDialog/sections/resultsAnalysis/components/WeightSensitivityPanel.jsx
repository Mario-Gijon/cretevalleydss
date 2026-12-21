import { useEffect, useId, useRef, useState } from "react";
import { Alert, Button, CircularProgress, FormControl, InputLabel, MenuItem, Select, Stack, Typography } from "@mui/material";
import ResultsChartCard from "./ResultsChartCard.jsx";
import SampledSensitivityChart from "./SampledSensitivityChart.jsx";

const sameSnapshot = (a, b) => !!a?.snapshotHash && !!b?.snapshotHash && ["version", "stageResultId", "executionAttemptId", "modelId", "snapshotHash"].every(k => a?.[k] === b?.[k]);

// Adapters validate the transport and return exact, alternative-ordered samples.
// The scope identifies the official execution, and the token pins subsequent reads.
export default function WeightSensitivityPanel({ adapter, scope, refreshPayload }) {
  const { criteria, alternatives, spec, colorIds } = adapter;
  const [selectedId, setSelectedId] = useState(criteria[0]?.id);
  const criterion = criteria.find(c => c.id === selectedId) ?? criteria[0];
  const [state, setState] = useState(null);
  const [retry, setRetry] = useState(0);
  const cache = useRef({ scope: null, token: null, samples: new Map() });
  const label = useId();
  useEffect(() => {
    if (!criterion || !scope) return undefined;
    if (cache.current.scope !== scope) cache.current = { scope, token: null, samples: new Map() };
    const store = cache.current;
    if (store.stale) { setState({ scope, id: criterion.id, status: "stale" }); return undefined; }
    const cached = store.samples.get(criterion.id);
    if (cached) { setState({ scope, id: criterion.id, ...cached }); return undefined; }
    const controller = new AbortController();
    let active = true;
    setState({ scope, id: criterion.id, status: "loading" });
    Promise.resolve().then(() => adapter.read(criterion, store.token, controller.signal)).then(result => {
      if (!active) return;
      if (result?.status === "stale" || (store.token && result?.token && !sameSnapshot(store.token, result.token))) {
        store.stale = true;
        store.samples.clear();
        setState({ scope, id: criterion.id, status: "stale" }); return;
      }
      if (!result?.token || !Array.isArray(result.entries) || !result.entries.length) {
        setState({ scope, id: criterion.id, status: "error" }); return;
      }
      store.token = result.token;
      const next = { ...result, status: result.partial ? "partial" : "ready" };
      store.samples.set(criterion.id, next);
      setState({ scope, id: criterion.id, ...next });
    }).catch(() => { if (active) setState({ scope, id: criterion.id, status: "error" }); });
    return () => { active = false; controller.abort(); };
  }, [adapter, criterion, scope, retry]);
  if (!criterion || !scope) return null;
  const current = state?.scope === scope && state.id === criterion.id ? state : null;
  const entries = current?.entries ?? [];
  const reload = () => {
    if (current?.status === "stale") { refreshPayload?.(); return; }
    cache.current.samples.delete(criterion.id);
    setRetry(n => n + 1);
  };
  return <ResultsChartCard component="section" aria-label="Weight Sensitivity" title="Weight Sensitivity"
    description={`See how each alternative’s ${spec.metricName} changes with the selected criterion’s weight. ${spec.preference === "lower" ? "Lower" : "Higher"} lines rank ahead.`}
    info={{ details: spec.info || "Other weights retain their relative proportions. Tooltips show exact samples. Connecting lines do not establish intermediate values or crossing points." }}>
    <Stack spacing={1.5}>
      <FormControl color="secondary" size="small" sx={{ width: { xs: "100%", sm: 300 } }}>
        <InputLabel id={label}>Criterion</InputLabel>
        <Select labelId={label} label="Criterion" value={criterion.id} onChange={e => setSelectedId(e.target.value)}>
          {criteria.map(c => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
        </Select>
      </FormControl>
      <SampledSensitivityChart alternatives={alternatives} entries={entries} colorIds={colorIds} sampled exactTable
        yMax={spec.max ?? 1} yMin={spec.min ?? 0} xLabel="Criterion weight"
        label={spec.chartLabel || `Calculated ${spec.metricName} by criterion weight`}
        valueLabel={spec.metricLabel} valueName={spec.metricName} />
      <Stack aria-live="polite">
        {(!current || current.status === "loading") && <Stack direction="row" gap={1} alignItems="center"><CircularProgress size={18} /><Typography>Loading sensitivity samples…</Typography></Stack>}
        {["error", "stale", "partial"].includes(current?.status) && <Alert severity={current.status === "partial" ? "info" : "warning"}
          action={current.status === "stale" && !refreshPayload ? undefined : <Button color="secondary" onClick={reload}>{current.status === "stale" ? "Reload" : "Retry"}</Button>}>
          {current.status === "stale" ? "The official execution changed. Reload the issue to inspect its current sensitivity."
            : current.status === "partial" ? "Some sensitivity samples are unavailable." : "Weight sensitivity is unavailable."}
        </Alert>}
      </Stack>
    </Stack>
  </ResultsChartCard>;
}
