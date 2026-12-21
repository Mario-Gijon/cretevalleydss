import { useContext } from "react";
import { FinishedIssueDialogContext } from "../../../context/finishedIssueDialog.context";
import { vikorStrategyClient } from "../../../../../services/experimentalLab.service.js";
import SharedModelWeightSensitivity from "../components/SharedModelWeightSensitivity.jsx";
import { supportsVikorWeightView } from "./vikorLabExecution.js";

// Transport adapters are fixed in the client. A descriptor cannot select a URL.
const transports = {
  // This is a declared Analysis capability, not an Experimental Lab entitlement.
  vikorWeightsV1: { read: vikorStrategyClient.weightSensitivity, eligible: supportsVikorWeightView },
};

export function DeclaredWeightSensitivity({ execution }) {
  const dialog = useContext(FinishedIssueDialogContext);
  const payload = dialog?.dialog?.payload;
  const facts = execution?.stageAnalyses?.alternativeEvaluation?.analysis?.facts;
  const spec = facts?.weightSensitivity;
  const adapter = Object.hasOwn(transports, spec?.transport) ? transports[spec.transport] : null;
  if (execution.key !== "base" || !facts?.available || facts.sourcePhase !== execution.sourcePhase
    || spec?.version !== 1 || !adapter || !adapter.eligible(payload, facts)
    || !spec.fixedParameter
    || !Array.isArray(facts.items)) return null;
  return <SharedModelWeightSensitivity execution={execution} model="vikor" />;
}
