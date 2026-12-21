import { useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { Alert, Button, FormControl, InputLabel, MenuItem, Select, Stack, Typography } from "@mui/material";
import { FinishedIssueDialogContext } from "../../../context/finishedIssueDialog.context";
import { readNumericSensitivity } from "../../../../../services/numericSensitivity.service.js";
import { numericScoreScales, waspasChartMax } from "../logic/numericScoreScales.js";
import ResultsChartCard from "./ResultsChartCard.jsx";
import SampledSensitivityChart from "./SampledSensitivityChart.jsx";

const unit = (v) => Number.isFinite(v) && v >= 0 && v <= 1;
export function validNumericSamples(data, criterion, facts, model = "aras") {
  const ids = data?.alternativeIds, samples = data?.samples;
  if (data?.version !== 1 || data.criterionId !== criterion.id || data.base?.executionAttemptId !== facts.attemptId
    || !/^[a-f\d]{64}$/.test(data.base?.snapshotHash || "") || !Array.isArray(ids)
    || ids.length !== facts.items.length || new Set(ids).size !== ids.length
    || !facts.items.every((a) => ids.includes(a.id)) || !Array.isArray(samples)
    || samples.length < 101 || samples.length > 102) return false;
  const grid = new Set(samples.map((s) => s.weight));
  if (!Array.from({ length: 101 }, (_, i) => i / 100).every((v) => grid.has(v))) return false;
  if (samples.some((s, i) => !unit(s.weight) || (i && s.weight <= samples[i - 1].weight)
    || (s.status === "undefined" ? model === "waspas" || s.scores !== null || s.ranks !== null
      : s.status !== "valid" || !Array.isArray(s.scores) || s.scores.length !== ids.length || !s.scores.every(numericScoreScales[model]?.(facts, criterion, s.weight) ?? (() => false))
        || !Array.isArray(s.ranks) || s.ranks.length !== ids.length
        || s.ranks.some((r) => !Number.isInteger(r) || r < 1 || r > ids.length)))) return false;
  const official = samples.find((s) => s.weight === criterion.weight);
  return official?.status === "valid" && facts.items.every((a) => official.scores[ids.indexOf(a.id)] === a.score
    && official.ranks[ids.indexOf(a.id)] === a.rank);
}

export default function NumericWeightSensitivity({ execution, model, readSensitivity = readNumericSensitivity }) {
  const dialog = useContext(FinishedIssueDialogContext);
  const issueId = dialog?.dialog?.payload?.issue?.id;
  const facts = execution?.stageAnalyses?.alternativeEvaluation?.analysis?.facts;
  const criteria = useMemo(() => facts?.available && facts.sourcePhase === execution.sourcePhase
    && Array.isArray(facts.criteria) && (model !== "marcos" || facts.criteria.length >= 2)
    && Array.isArray(facts.items) && facts.items.length >= 2
    && facts.items.length <= 64 && facts.criteria.length <= 32 && facts.items.length * facts.criteria.length * 102 <= 10000
    && facts.criteria.every((c) => typeof c.id === "string" && typeof c.name === "string" && unit(c.weight))
    && Math.abs(facts.criteria.reduce((s, c) => s + c.weight, 0) - 1) <= (model === "marcos" ? 0.0015 : 1e-12)
    ? facts.criteria.filter((c) => model === "marcos" || facts.criteria.some((other) => other.id !== c.id && other.weight > 0)) : [],
  [facts, execution.sourcePhase, model]);
  const [index, setIndex] = useState(0), [result, setResult] = useState(null);
  const [status, setStatus] = useState("loading"), [retry, setRetry] = useState(0);
  const cache = useRef(new Map()), snapshot = useRef(null), label = useId(), criterion = criteria[index] ?? criteria[0];
  const scope = `${model}:${issueId}:${facts?.attemptId}`;
  useEffect(() => {
    if (!issueId || !facts?.attemptId || !criterion) return undefined;
    if (snapshot.current?.scope !== scope) snapshot.current = { scope, hash: undefined };
    const cacheKey = `${scope}:${criterion.id}`;
    const cached = cache.current.get(cacheKey);
    if (cached) { setResult(cached); setStatus("ready"); return undefined; }
    const controller = new AbortController();
    let active = true;
    setStatus("loading"); setResult(null);
    readSensitivity(model, issueId, { criterionId: criterion.id, executionAttemptId: facts.attemptId,
      snapshotHash: snapshot.current.hash }, controller.signal).then((response) => {
      if (!active) return;
      const data = response?.data;
      if (!response?.success || !validNumericSamples(data, criterion, facts, model)
        || (snapshot.current.hash && snapshot.current.hash !== data.base.snapshotHash)) {
        setStatus("error"); return;
      }
      snapshot.current = { scope, hash: data.base.snapshotHash };
      cache.current.set(cacheKey, data); setResult(data); setStatus("ready");
    }).catch(() => { if (active) setStatus("error"); });
    return () => { active = false; controller.abort(); };
  }, [model, readSensitivity, issueId, facts, criterion, retry, scope]);
  if (!issueId || !facts?.attemptId) return null;
  if (model === "marcos" && facts.available && !criteria.length) return <ResultsChartCard component="section" aria-label="MARCOS Weight Sensitivity">
    <Typography component="h3" variant="h6">Weight Sensitivity</Typography>
    <Typography variant="body2" color="text.secondary">{facts.criteria?.length === 1
      ? "A single criterion has no other weight to redistribute."
      : "This execution exceeds the supported weight grid dimensions or has unsupported weights."}</Typography>
  </ResultsChartCard>;
  if (!criteria.length) return null;
  const entries = status === "ready" && result?.base?.executionAttemptId === facts.attemptId && result?.criterionId === criterion.id ? result.samples.map((s) => ({
    weights: [s.weight], scores: facts.items.map((a) => s.status === "valid" ? s.scores[result.alternativeIds.indexOf(a.id)] : null),
  })) : null;
  return <ResultsChartCard component="section" aria-label={`${model.toUpperCase()} Weight Sensitivity`}>
    <Stack spacing={1.5}>
      <Typography component="h3" variant="h6">Weight Sensitivity</Typography>
      <Typography variant="body2" color="text.secondary">Each line shows an alternative&apos;s {model === "edas" ? "EDAS appraisal" : model === "waspas" ? "WASPAS score" : model === "marcos" ? "MARCOS utility" : "ARAS score"} at sampled weights for the selected criterion. The other weights retain their relative proportions. {model === "marcos" && "When no other weight is positive, the remainder is shared equally. Both references are recalculated at each sample. "}Higher scores are preferred when the criteria distinguish the alternatives. Lines connect samples for readability and do not establish values between them. Undefined samples leave gaps.</Typography>
      <FormControl color="secondary" size="small" sx={{ width: { xs: "100%", sm: 300 } }}>
        <InputLabel id={label}>Criterion</InputLabel>
        <Select labelId={label} label="Criterion" value={Math.max(0, criteria.indexOf(criterion))} onChange={(e) => setIndex(Number(e.target.value))}>
          {criteria.map((c, i) => <MenuItem key={c.id} value={i}>{c.name}</MenuItem>)}
        </Select>
      </FormControl>
      {entries && <SampledSensitivityChart key={criterion.id} alternatives={facts.items} entries={entries} sampled
        yMax={model === "waspas" ? waspasChartMax(facts) : 1} xLabel="Criterion weight" label={`Calculated ${model === "edas" ? "EDAS appraisal" : model === "waspas" ? "WASPAS score" : model === "marcos" ? "MARCOS utility" : "ARAS score"} by criterion weight`} valueLabel={model === "edas" ? "EDAS appraisal" : model === "waspas" ? "WASPAS score" : model === "marcos" ? "MARCOS utility" : "ARAS score"} valueName="score" />}
      <Stack aria-live="polite">
        {status === "loading" && <Typography variant="body2">Loading sensitivity samples…</Typography>}
        {status === "error" && <Alert severity="warning" action={<Button color="secondary" onClick={() => setRetry((n) => n + 1)}>Retry</Button>}>Weight sensitivity is unavailable. Reload the issue if its execution changed.</Alert>}
        {entries && result.samples.some((s) => s.status === "undefined") && <Typography variant="caption" color="text.secondary">{model === "aras" || model === "marcos" ? "Some weights activate a criterion outside the normalization domain. Those samples are undefined." : "Some weights activate a criterion without a positive average. Those samples are undefined."}</Typography>}
      </Stack>
    </Stack>
  </ResultsChartCard>;
}
