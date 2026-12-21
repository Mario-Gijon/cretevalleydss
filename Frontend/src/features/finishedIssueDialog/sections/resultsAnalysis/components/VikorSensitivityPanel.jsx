import { useContext, useMemo } from "react";
import { Stack } from "@mui/material";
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
    <ResultsChartCard component="section" aria-label="VIKOR strategy sensitivity"
      title="Strategy sensitivity" description="See how each alternative’s Q responds to the balance between the two shortfalls. Move right to put more emphasis on the overall shortfall; lower lines rank ahead."
      info={{ details: "Overall and largest shortfalls are held fixed. This view changes the strategy coefficient v, not the criterion weights." }}>
      <Stack spacing={1.5}>

        <VikorCurveChart alternatives={contract.lines} entries={entries}
          xLabel="Strategy coefficient (v)" label="VIKOR Q by strategy coefficient" />
      </Stack>
    </ResultsChartCard>
    {execution.key === "base" && weightViewEnabled && supportsVikorWeightView(dialog?.dialog?.payload, facts) && <VikorWeightSensitivity key={`${dialog?.dialog?.payload?.issue?.id}:${contract.attemptId}`} issueId={dialog?.dialog?.payload?.issue?.id}
      facts={facts} lines={contract.lines} refreshPayload={dialog?.lab?.refreshPayload} />}
  </Stack>;
}
