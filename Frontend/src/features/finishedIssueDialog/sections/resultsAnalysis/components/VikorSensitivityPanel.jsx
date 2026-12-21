import { useMemo } from "react";
import { Stack } from "@mui/material";
import { readVikorSensitivity } from "../logic/vikorSensitivity.js";
import ResultsChartCard from "./ResultsChartCard.jsx";
import VikorCurveChart from "./VikorCurveChart.jsx";
import SharedModelWeightSensitivity from "./SharedModelWeightSensitivity.jsx";

export default function VikorSensitivityPanel({ execution }) {
  const contract = useMemo(() => readVikorSensitivity(execution), [execution]);
  const entries = useMemo(() => contract && Array.from({ length: 101 }, (_, i) => {
    const v = i / 100;
    return { weights: [v], scores: contract.lines.map((line) => v * line.s + (1 - v) * line.r) };
  }), [contract]);
  if (!contract) return null;
  return <Stack spacing={1.4} sx={{ minWidth: 0 }}>
    <ResultsChartCard component="section" aria-label="VIKOR strategy sensitivity"
      title="Strategy sensitivity" description="See how each alternative’s Q responds to the balance between the two shortfalls. Move right to put more emphasis on the overall shortfall; lower lines rank ahead."
      info={{ details: "Overall and largest shortfalls are held fixed. This view changes the strategy coefficient v, not the criterion weights." }}>
      <Stack spacing={1.5}>

        <VikorCurveChart alternatives={contract.lines} entries={entries}
          xLabel="Strategy coefficient (v)" label="VIKOR Q by strategy coefficient" />
      </Stack>
    </ResultsChartCard>
    {execution.key === "base" && <SharedModelWeightSensitivity execution={execution} model="vikor" />}
  </Stack>;
}
