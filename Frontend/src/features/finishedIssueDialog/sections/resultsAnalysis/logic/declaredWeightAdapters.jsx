import { useContext } from "react";
import { FinishedIssueDialogContext } from "../../../context/finishedIssueDialog.context";
import { vikorStrategyClient } from "../../../../../services/experimentalLab.service.js";
import CriterionWeightSamples from "../components/CriterionWeightSamples.jsx";
import { supportsVikorWeightView } from "./vikorLabExecution.js";

// Transport adapters are fixed in the client. A descriptor cannot select a URL.
const transports = {
  vikorWeightsV1: { read: vikorStrategyClient.weightSensitivity, eligible: (payload, facts) => {
    const cap = payload?.issue?.experimentalLabCapability;
    return cap?.version === 1 && cap.contract === "vikorNumericWeightsV1" && Object.keys(cap).length === 2
      && supportsVikorWeightView(payload, facts);
  } },
};

export function DeclaredWeightSensitivity({ execution }) {
  const dialog = useContext(FinishedIssueDialogContext);
  const payload = dialog?.dialog?.payload;
  const facts = execution?.stageAnalyses?.alternativeEvaluation?.analysis?.facts;
  const spec = facts?.weightSensitivity;
  const adapter = Object.hasOwn(transports, spec?.transport) ? transports[spec.transport] : null;
  if (execution.key !== "base" || !facts?.available || facts.sourcePhase !== execution.sourcePhase
    || spec?.version !== 1 || !adapter || !adapter.eligible(payload, facts)
    || payload?.issue?.enableExperimentalLab !== true || !spec.fixedParameter
    || !Array.isArray(facts.items)) return null;
  return <CriterionWeightSamples key={payload.issue.id + ":" + facts.attemptId} issueId={payload.issue.id}
    facts={facts} lines={facts.items} spec={spec} readSamples={adapter.read}
    refreshPayload={dialog?.lab?.refreshPayload} />;
}
