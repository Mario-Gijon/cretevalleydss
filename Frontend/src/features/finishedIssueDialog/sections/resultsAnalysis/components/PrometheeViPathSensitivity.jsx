import { Stack, Typography } from "@mui/material";
import { selectPrometheeViDecoration } from "../../dashboard/logic/selectPrometheeViEvidence.js";
import ResultsChartCard from "./ResultsChartCard.jsx";
import SampledSensitivityChart from "./SampledSensitivityChart.jsx";

export default function PrometheeViPathSensitivity({ execution }) {
  const e=execution.rawOutput?.prometheeViRanking, samples=execution.rawOutput?.prometheeViFlows?.pathSamples;
  if (!selectPrometheeViDecoration(execution,execution.ranking) || !Array.isArray(samples) || samples.length!==21
    || samples.some((s,i) => s.t!==i/20 || (s.scores!==null && (!Array.isArray(s.scores)
      || s.scores.length!==e.alternativeIds.length || s.scores.some((v) => !Number.isFinite(v) || Math.abs(v)>1+1e-12))))) return null;
  const p=e.parameters;
  if (Array.isArray(p?.lower) && Array.isArray(p?.upper) && p.lower.length===p.upper.length
    && p.lower.every((v,i) => v===p.upper[i])) return <ResultsChartCard component="section">
    <Typography component="h3" variant="h6">Fixed weights</Typography>
    <Typography variant="body2" color="text.secondary">Every lower bound equals its upper bound. There is no weight range to explore.</Typography>
  </ResultsChartCard>;
  const alternatives=e.alternativeIds.map((id) => execution.ranking.find((a) => a.id===id));
  if (alternatives.some((a) => !a)) return null;
  const entries=samples.map((s) => ({weights:[s.t],scores:s.scores || alternatives.map(() => null)}));
  return <ResultsChartCard component="section" aria-label="PROMETHEE VI weight path">
    <Stack spacing={1.5}>
      <Typography component="h3" variant="h6">Weight path sensitivity</Typography>
      <Typography variant="body2" color="text.secondary">Each line follows an alternative’s net preference as all raw weights move together from their lower to upper bounds. The horizontal axis gives the shared path position. Points are calculated at the displayed positions. Other combinations of weights are outside this view.</Typography>
      <SampledSensitivityChart alternatives={alternatives} entries={entries} sampled yMin={-1} yMax={1}
        xLabel="Path position" sampleLabel="path position" label="Net preference along the configured weight path"
        valueLabel="Net preference flow" valueName="net flow" />
      {samples[0].scores===null && <Typography variant="caption" color="text.secondary">The lower bounds have zero total weight, so the first position is undefined.</Typography>}
    </Stack>
  </ResultsChartCard>;
}
