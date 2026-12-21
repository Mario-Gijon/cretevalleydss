import { useContext, useMemo } from "react";
import { FinishedIssueDialogContext } from "../../../context/finishedIssueDialog.context";
import { numericWeightAdapter, vikorWeightAdapter } from "../logic/weightSensitivityAdapters.js";
import WeightSensitivityPanel from "./WeightSensitivityPanel.jsx";

export default function SharedModelWeightSensitivity({ execution, model }) {
  const dialog = useContext(FinishedIssueDialogContext);
  const payload = dialog?.dialog?.payload;
  const facts = execution?.stageAnalyses?.alternativeEvaluation?.analysis?.facts
    ?? execution?.alternativeEvaluationAnalysis?.analysis?.facts;
  const issueId = payload?.issue?.id;
  const adapter = useMemo(() => !facts || !issueId || !["vikor", "waspas"].includes(model) ? null : model === "vikor"
    ? vikorWeightAdapter(payload, facts, execution.alternativeColorIds)
    : numericWeightAdapter(issueId, facts, model, execution.alternativeColorIds),
  [facts, issueId, model, payload, execution.alternativeColorIds]);
  if (execution.key !== "base" || execution.modelApiKey !== model || !facts?.available
    || facts.sourcePhase !== execution.sourcePhase || !facts.attemptId || !adapter?.criteria.length
    || !Array.isArray(facts.items) || facts.items.length < (model === "waspas" ? 1 : 2)) return null;
  if (model === "waspas" && (facts.items.length > 64 || facts.criteria.length > 32
    || !Number.isFinite(facts.lambda))) return null;
  return <WeightSensitivityPanel adapter={adapter} scope={JSON.stringify([issueId, model, facts.attemptId, execution.sourcePhase, adapter.cacheVariant, facts])}
    refreshPayload={dialog?.lab?.refreshPayload} />;
}
