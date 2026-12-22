import { useContext } from "react";
import { FinishedIssueDialogContext } from "../../../context/finishedIssueDialog.context";
import SharedModelWeightSensitivity from "../components/SharedModelWeightSensitivity.jsx";
import { supportsVikorWeightView } from "./vikorLabExecution.js";
import { supportsEdasWeightView } from "./edasWeightAdapter.js";
import EdasWeightSensitivity from "../components/EdasWeightSensitivity.jsx";
import { supportsArasWeightView } from "./arasWeightAdapter.js";
import ArasWeightSensitivity from "../components/ArasWeightSensitivity.jsx";
import { supportsMarcosWeightView } from "./marcosWeightAdapter.js";
import MarcosWeightSensitivity from "../components/MarcosWeightSensitivity.jsx";

// Transport adapters are fixed in the client. A descriptor cannot select a URL.
const transports = {
  // This is a declared Analysis capability, not an Experimental Lab entitlement.
  vikorWeightsV1: { eligible: supportsVikorWeightView, accepts: spec => Boolean(spec.fixedParameter),
    Component: SharedModelWeightSensitivity, props: { model: "vikor" } },
  edasWeightsV1: { eligible: supportsEdasWeightView, accepts: spec => spec.recordedField === "score"
    && spec.min === 0 && spec.max === 1 && spec.preference === "higher", Component: EdasWeightSensitivity },
  arasWeightsV1: { eligible: supportsArasWeightView, accepts: spec => spec.recordedField === "score"
    && spec.min === 0 && spec.max === 1 && spec.preference === "higher", Component: ArasWeightSensitivity },
  marcosWeightsV1: { eligible: supportsMarcosWeightView, accepts: spec => spec.recordedField === "score"
    && spec.min === 0 && spec.max === 1 && spec.preference === "higher"
    && spec.metricName === "MARCOS utility" && spec.metricLabel === "MARCOS utility", Component: MarcosWeightSensitivity },
};

export function DeclaredWeightSensitivity({ execution }) {
  const dialog = useContext(FinishedIssueDialogContext);
  const payload = dialog?.dialog?.payload;
  const facts = execution?.stageAnalyses?.alternativeEvaluation?.analysis?.facts;
  const spec = facts?.weightSensitivity;
  const adapter = Object.hasOwn(transports, spec?.transport) ? transports[spec.transport] : null;
  if (execution.key !== "base" || !facts?.available || facts.sourcePhase !== execution.sourcePhase
    || spec?.version !== 1 || !adapter || !adapter.eligible(payload, facts)
    || !adapter.accepts(spec)
    || !Array.isArray(facts.items)) return null;
  const { Component, props } = adapter;
  return <Component execution={execution} {...props} />;
}
