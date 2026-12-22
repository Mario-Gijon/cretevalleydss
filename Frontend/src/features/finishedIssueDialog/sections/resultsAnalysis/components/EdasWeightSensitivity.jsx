import { useContext, useMemo } from "react";
import { FinishedIssueDialogContext } from "../../../context/finishedIssueDialog.context";
import { edasWeightAdapter } from "../logic/edasWeightAdapter.js";
import WeightSensitivityPanel from "./WeightSensitivityPanel.jsx";

export default function EdasWeightSensitivity({ execution }) {
  const dialog = useContext(FinishedIssueDialogContext);
  const payload = dialog?.dialog?.payload;
  const facts = execution?.stageAnalyses?.alternativeEvaluation?.analysis?.facts;
  const colors = execution?.alternativeColorIds;
  const adapter = useMemo(() => edasWeightAdapter(payload, facts, colors), [payload, facts, colors]);
  if (execution?.key !== "base" || execution.modelApiKey !== "edas" || facts?.sourcePhase !== execution.sourcePhase
    || !adapter.criteria.length) return null;
  return <WeightSensitivityPanel adapter={adapter}
    scope={JSON.stringify([payload.issue.id, execution.modelApiKey, facts.attemptId, execution.sourcePhase, facts])}
    refreshPayload={dialog?.lab?.refreshPayload} />;
}
