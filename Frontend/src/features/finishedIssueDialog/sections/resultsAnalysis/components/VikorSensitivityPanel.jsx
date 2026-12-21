import { useContext, useMemo } from "react";
import { Stack, Typography } from "@mui/material";
import { FinishedIssueDialogContext } from "../../../context/finishedIssueDialog.context";
import { readVikorSensitivity } from "../logic/vikorSensitivity.js";
import { supportsVikorWeightView } from "../logic/vikorLabExecution.js";
import ResultsChartCard from "./ResultsChartCard.jsx";
import VikorCurveChart from "./VikorCurveChart.jsx";
import VikorWeightSensitivity from "./VikorWeightSensitivity.jsx";

export default function VikorSensitivityPanel({ execution }) {
  const dialog = useContext(FinishedIssueDialogContext);
  const contract = useMemo(() => readVikorSensitivity(execution), [execution]);
  const entries = useMemo(() => contract && Array.from({ length: 101 }, (_, i) => {
    const v = i / 100;
    return { weights: [v], scores: contract.lines.map((line) => v * line.s + (1 - v) * line.r) };
  }), [contract]);
  const facts = execution?.stageAnalyses?.alternativeEvaluation?.analysis?.facts;
  const issue = dialog?.dialog?.payload?.issue;
  const weightViewEnabled = issue?.experimentalLabCapability?.contract !== "vikorNumericWeightsV1"
    || issue.enableExperimentalLab === true;
  if (!contract) return null;
  return <Stack spacing={1.4} sx={{ minWidth: 0 }}>
    <ResultsChartCard component="section" aria-label="VIKOR strategy sensitivity">
      <Stack spacing={1.5}>
        <Typography component="h3" variant="h6">Strategy sensitivity</Typography>
        <Typography variant="body2" color="text.secondary">Each line shows an alternative&apos;s Q as the balance between overall and individual shortfalls changes. Move right to give more importance to the overall shortfall. Lower Q ranks ahead. With the recorded shortfalls held fixed, the lines show where the order can change as the balance shifts.</Typography>
        <VikorCurveChart alternatives={contract.lines} entries={entries}
          xLabel="Strategy coefficient (v)" label="VIKOR Q by strategy coefficient" />
      </Stack>
    </ResultsChartCard>
    {execution.key === "base" && weightViewEnabled && supportsVikorWeightView(dialog?.dialog?.payload, facts) && <VikorWeightSensitivity key={`${dialog?.dialog?.payload?.issue?.id}:${contract.attemptId}`} issueId={dialog?.dialog?.payload?.issue?.id}
      facts={facts} lines={contract.lines} refreshPayload={dialog?.lab?.refreshPayload} />}
  </Stack>;
}
