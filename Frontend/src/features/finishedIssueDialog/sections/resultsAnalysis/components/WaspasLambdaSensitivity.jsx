import { Stack } from "@mui/material";
import ResultsChartCard from "./ResultsChartCard.jsx";
import VikorCurveChart from "./VikorCurveChart.jsx";
import { waspasChartMax } from "../logic/numericScoreScales.js";

export default function WaspasLambdaSensitivity({ execution }) {
  const facts = execution?.stageAnalyses?.alternativeEvaluation?.analysis?.facts;
  if (!facts?.available || facts.sourcePhase !== execution.sourcePhase || !facts.scaleDefined
    || !Number.isFinite(facts.lambda) || facts.lambda < 0 || facts.lambda > 1 || !Array.isArray(facts.items)
    || facts.items.length < 2 || facts.items.some((a) => ![a.wsm,a.wpm,a.score].every(Number.isFinite)
      || Math.abs(facts.lambda*a.wsm + (1-facts.lambda)*a.wpm-a.score) > 3e-13)) return null;
  const values = [...new Set([0, facts.lambda, 1])].sort((a,b) => a-b);
  const entries = values.map((l) => ({ weights: [l], scores: facts.items.map((a) =>
    l === facts.lambda ? a.score : l === 0 ? a.wpm : a.wsm) }));
  return <ResultsChartCard component="section" aria-label="WASPAS balance sensitivity"
      title="Balance Sensitivity" description="Compare how scores change between the weighted product on the left and weighted sum on the right. Where two lines meet, the scores are equal."
      info={{ details: "Criterion weights stay fixed. The combined score varies linearly between the weighted product at zero and the weighted sum at one." }}>
    <Stack spacing={1.5}>

      <VikorCurveChart alternatives={facts.items} entries={entries} xLabel="Balance (λ)" label="WASPAS score by balance"
        valueLabel="WASPAS score" valueName="Score" yMax={waspasChartMax(facts)} />
    </Stack>
  </ResultsChartCard>;
}
