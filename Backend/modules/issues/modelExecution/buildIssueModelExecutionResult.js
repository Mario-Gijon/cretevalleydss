import { normalizeModelExecutionResult } from "./normalizeModelExecutionResult.js";
import { createInternalError } from "../../../utils/common/errors.js";
import { isValidVikorRankingEvidence } from "./validateVikorRankingEvidence.js";

export const buildIssueModelExecutionResult = ({
  issue,
  message,
  result,
  structureKey,
  issueUpdates,
  nextCurrentStage,
}) => {
  const hasVikorRanking = issue.apiModelKey === "vikor" && result?.rawOutput?.vikorRanking != null;
  if (hasVikorRanking && !isValidVikorRankingEvidence(result)) {
    throw createInternalError("Invalid VIKOR ranking evidence", { field: "result.rawOutput.vikorRanking" });
  }
  const normalizedResult = normalizeModelExecutionResult({
    result, options: { allowTies: issue.inputContractVersion === 2 || hasVikorRanking },
  });

  return {
    message,
    consensusMeasure: normalizedResult.consensusMeasure,
    rankedAlternatives: normalizedResult.rankedAlternatives,
    collectiveEvaluations: normalizedResult.collectiveEvaluations,
    plotsGraphic: normalizedResult.plotsGraphic,
    modelExecution: {
      kind: "decisionModelsService",
      structureKey,
      apiModelKey: issue.apiModelKey,
      apiEndpointPath: issue.apiEndpoint.path,
      executedAt: new Date(),
    },
    rawOutput: normalizedResult.rawOutput,
    issueUpdates,
    nextCurrentStage,
  };
};
