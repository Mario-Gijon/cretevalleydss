import { isValidPrometheeViRankingEvidence } from "./validatePrometheeViRankingEvidence.js";
import { normalizeModelExecutionResult } from "./normalizeModelExecutionResult.js";
import { createInternalError } from "../../../utils/common/errors.js";
import { isValidBordaRankingEvidence } from "./validateBordaRankingEvidence.js";
import { isValidEdasRankingEvidence } from "./validateEdasRankingEvidence.js";
import { isValidWaspasRankingEvidence } from "./validateWaspasRankingEvidence.js";
import { isValidMarcosRankingEvidence } from "./validateMarcosRankingEvidence.js";
import { isValidArasRankingEvidence } from "./validateArasRankingEvidence.js";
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
  const hasBordaRanking = issue.apiModelKey === "borda" && result?.rawOutput?.bordaRanking?.version === 2;
  const hasWaspasRanking = issue.apiModelKey === "waspas" && result?.rawOutput?.waspasRanking != null;
  if (hasWaspasRanking && !isValidWaspasRankingEvidence(result)) {
    throw createInternalError("Invalid WASPAS ranking evidence", { field: "result.rawOutput.waspasRanking" });
  }
  const hasPrometheeViRanking = issue.apiModelKey === "promethee_vi" && result?.rawOutput?.prometheeViRanking != null;
  if (hasPrometheeViRanking && !isValidPrometheeViRankingEvidence(result)) {
    throw createInternalError("Invalid PROMETHEE VI ranking evidence", { field: "result.rawOutput.prometheeViRanking" });
  }
  const hasMarcosRanking = issue.apiModelKey === "marcos" && result?.rawOutput?.marcosRanking != null;
  if (hasMarcosRanking && !isValidMarcosRankingEvidence(result)) {
    throw createInternalError("Invalid MARCOS ranking evidence", { field: "result.rawOutput.marcosRanking" });
  }
  const hasArasRanking = issue.apiModelKey === "aras" && result?.rawOutput?.arasRanking != null;
  if (hasArasRanking && !isValidArasRankingEvidence(result)) {
    throw createInternalError("Invalid ARAS ranking evidence", { field: "result.rawOutput.arasRanking" });
  }
  const hasEdasRanking = issue.apiModelKey === "edas" && result?.rawOutput?.edasRanking != null;
  if (hasEdasRanking && !isValidEdasRankingEvidence(result)) {
    throw createInternalError("Invalid EDAS ranking evidence", { field: "result.rawOutput.edasRanking" });
  }
  if (issue.apiModelKey === "borda" && result?.rawOutput?.bordaRanking != null
    && ![1, 2].includes(result.rawOutput.bordaRanking.version)) {
    throw createInternalError("Unsupported Borda ranking evidence", { field: "result.rawOutput.bordaRanking" });
  }
  if (hasBordaRanking && !isValidBordaRankingEvidence(result)) {
    throw createInternalError("Invalid Borda ranking evidence", { field: "result.rawOutput.bordaRanking" });
  }
  const normalizedResult = normalizeModelExecutionResult({
    result, options: { allowTies: issue.inputContractVersion === 2 || hasVikorRanking || hasBordaRanking || hasEdasRanking || hasArasRanking || hasWaspasRanking || hasMarcosRanking || hasPrometheeViRanking },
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
