import { useContext, useEffect, useMemo, useState } from "react";
import { Alert, Button, Typography } from "@mui/material";
import { experimentalLabClient } from "../../../../../services/experimentalLab.service.js";
import { readSensitivityContract } from "../logic/sensitivityWeights.js";
import { topsisWeightAdapter } from "../logic/weightSensitivityAdapters.js";
import WeightSensitivityPanel from "./WeightSensitivityPanel.jsx";
import ResultsChartCard from "./ResultsChartCard.jsx";
import { FinishedIssueDialogContext } from "../../../context/finishedIssueDialog.context";

export default function CriterionSensitivity({ context, labData, refreshPayload }) {
  const dialog = useContext(FinishedIssueDialogContext);
  const [contract, setContract] = useState(null);
  const [status, setStatus] = useState("loading");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const load = labData && retry === 0 ? Promise.resolve({ success: true, data: labData })
      : experimentalLabClient.read(context.issueId, controller.signal);
    load.then(response => {
      if (!active) return;
      const parsed = response?.success && readSensitivityContract(response.data, context);
      if (!parsed || (context.attemptId && parsed.token.executionAttemptId !== context.attemptId)
        || (context.stageResultId && parsed.token.stageResultId !== context.stageResultId)) {
        setContract(null); setStatus("error"); return;
      }
      setContract(parsed); setStatus("ready");
    }).catch(() => { if (active) setStatus("error"); });
    return () => { active = false; controller.abort(); };
  }, [context, labData, retry]);
  const adapter = useMemo(() => contract && (!context.stageResultId || contract.token.stageResultId === context.stageResultId) && topsisWeightAdapter(context, contract), [context, contract]);
  if (!adapter) return <ResultsChartCard title="Weight Sensitivity" description="See how relative closeness changes with criterion weight.">
    {status === "loading" ? <Typography>Loading sensitivity samples…</Typography> :
      <Alert severity="warning" action={<Button onClick={() => setRetry(n => n+1)}>Retry</Button>}>Weight sensitivity is unavailable.</Alert>}
  </ResultsChartCard>;
  return <WeightSensitivityPanel adapter={adapter} scope={JSON.stringify(contract.token)} refreshPayload={refreshPayload ?? dialog?.lab?.refreshPayload} />;
}
