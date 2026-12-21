import { selectFinishedIssueExecution } from "../../../logic/selectFinishedIssueExecution.js";
import { selectExecutionStageAnalyses } from "./selectExecutionStageAnalyses.js";
import { readVikorSensitivity } from "./vikorSensitivity.js";

// The Lab always refers to the official base, independently of comparison selection.
export function getVikorLabExecution(payload) {
  const issue = payload?.issue;
  if (!issue?.id || issue.isConsensus === true || issue.simulateConsensus === true) return null;
  if (issue.enableExperimentalLab !== true || issue.experimentalLabCapability?.version !== 1
    || issue.experimentalLabCapability?.contract !== "vikorNumericWeightsV1"
    || Object.keys(issue.experimentalLabCapability).length !== 2) return null;
  const base = selectFinishedIssueExecution(payload, "base");
  const modelApiKey = base.model?.technical?.apiModelKey ?? base.modelSpecificOutput?.apiModelKey;
  const execution = { key: "base", modelApiKey, sourcePhase: base.sourcePhase, rawOutput: base.rawOutput,
    stageAnalyses: selectExecutionStageAnalyses(payload, "base") };
  return readVikorSensitivity(execution) ? execution : null;
}

// This only suppresses unsupported controls. The server verifies the frozen
// execution input and snapshot again before calculating any samples.
export function supportsVikorWeightView(payload, facts) {
  const nodes = payload?.criteria?.nodes, domains = payload?.expressionDomains;
  return Array.isArray(facts?.criteria) && facts.criteria.length > 1
    && Array.isArray(nodes) && Array.isArray(domains)
    && facts.criteria.every((criterion) => {
      const node = nodes.find((n) => n?.id === criterion?.id);
      const domain = domains.find((d) => d?.id === node?.expressionDomainId);
      return ["numericContinuous", "numericDiscrete"].includes(domain?.typeKey)
        && (payload.issue?.inputContractVersion !== 2 || node?.evaluationMode === "expert");
    });
}
