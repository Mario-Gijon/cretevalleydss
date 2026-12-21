import { executeTrackedDecisionModelRequest } from "./executionEvidence.js";
import { isValidBordaRankingEvidence } from "./validateBordaRankingEvidence.js";
import { isValidEdasRankingEvidence } from "./validateEdasRankingEvidence.js";
import { isValidWaspasRankingEvidence } from "./validateWaspasRankingEvidence.js";
import { isValidPrometheeViRankingEvidence } from "./validatePrometheeViRankingEvidence.js";
import { isValidMarcosRankingEvidence } from "./validateMarcosRankingEvidence.js";
import { isValidArasRankingEvidence } from "./validateArasRankingEvidence.js";
import { createInternalError } from "../../../utils/common/errors.js";
import { normalizeModelExecutionResult } from "./normalizeModelExecutionResult.js";

const SCENARIO_NORMALIZATION_MESSAGES = {
  resultRequired: "Scenario model execution result is required",
  rankedAlternativesRequired:
    "Scenario model execution result.rankedAlternatives must be a non-empty array",
  rankedAlternativeInvalidEntry: "Invalid rankedAlternatives entry",
  rankedAlternativeNameRequired: "rankedAlternatives entry requires name",
  rankedAlternativeScoreRequired:
    "rankedAlternatives entry requires finite score",
  rankedAlternativeRankRequired:
    "rankedAlternatives entry requires positive rank",
  collectiveEvaluationsRequired:
    "Scenario model execution result.collectiveEvaluations is required",
  plotsGraphicRequired: "Scenario model execution result.plotsGraphic is required",
  consensusMeasureInvalid:
    "Scenario model execution result.consensusMeasure must be finite or null",
  rawOutputRequired: "Scenario model execution result.rawOutput is required",
};

export const executeScenarioModel = async ({
  requestPayload,
  targetRuntimeSnapshot,
  decisionModelsServiceBaseUrl,
  httpClient,
  executionAttemptInput,
}) => {
  const tracked = await executeTrackedDecisionModelRequest({
    attemptInput: executionAttemptInput,
    apiEndpointPath: targetRuntimeSnapshot.targetApiEndpoint.path,
    requestPayload,
    errorMessage: "Scenario model execution failed",
    decisionModelsServiceBaseUrl,
    httpClient,
    normalize: async (modelOutput) => {
      if (targetRuntimeSnapshot.targetApiModelKey === "borda" && modelOutput?.rawOutput?.bordaRanking != null
        && ![1, 2].includes(modelOutput.rawOutput.bordaRanking.version)) {
        throw createInternalError("Unsupported Borda ranking evidence", { field: "result.rawOutput.bordaRanking" });
      }
      const bordaV2 = targetRuntimeSnapshot.targetApiModelKey === "borda" && modelOutput?.rawOutput?.bordaRanking?.version === 2;
      const waspas = targetRuntimeSnapshot.targetApiModelKey === "waspas" && modelOutput?.rawOutput?.waspasRanking != null;
      if (waspas && !isValidWaspasRankingEvidence(modelOutput)) {
        throw createInternalError("Invalid WASPAS ranking evidence", { field: "result.rawOutput.waspasRanking" });
      }
      const promethee = targetRuntimeSnapshot.targetApiModelKey === "promethee_vi" && modelOutput?.rawOutput?.prometheeViRanking != null;
      if (promethee && !isValidPrometheeViRankingEvidence(modelOutput)) {
        throw createInternalError("Invalid PROMETHEE VI ranking evidence", { field: "result.rawOutput.prometheeViRanking" });
      }
      const marcos = targetRuntimeSnapshot.targetApiModelKey === "marcos" && modelOutput?.rawOutput?.marcosRanking != null;
      if (marcos && !isValidMarcosRankingEvidence(modelOutput)) {
        throw createInternalError("Invalid MARCOS ranking evidence", { field: "result.rawOutput.marcosRanking" });
      }
      const aras = targetRuntimeSnapshot.targetApiModelKey === "aras" && modelOutput?.rawOutput?.arasRanking != null;
      if (aras && !isValidArasRankingEvidence(modelOutput)) {
        throw createInternalError("Invalid ARAS ranking evidence", { field: "result.rawOutput.arasRanking" });
      }
      const edas = targetRuntimeSnapshot.targetApiModelKey === "edas" && modelOutput?.rawOutput?.edasRanking != null;
      if (edas && !isValidEdasRankingEvidence(modelOutput)) {
        throw createInternalError("Invalid EDAS ranking evidence", { field: "result.rawOutput.edasRanking" });
      }
      if (bordaV2 && !isValidBordaRankingEvidence(modelOutput)) {
        throw createInternalError("Invalid Borda ranking evidence", { field: "result.rawOutput.bordaRanking" });
      }
      return normalizeModelExecutionResult({
        result: modelOutput,
        messages: SCENARIO_NORMALIZATION_MESSAGES,
        options: {
          requireResultObject: false,
          validateAlternativeIdType: false,
          enforceRankOrdering: bordaV2 || edas || aras || waspas || marcos || promethee,
          allowTies: bordaV2 || edas || aras || waspas || marcos || promethee,
        },
      });
    },
  });
  const standardResult = tracked.result;

  const modelExecution = {
    kind: "decisionModelsService",
    structureKey:
      targetRuntimeSnapshot.targetEvaluationStructureKey,
    apiModelKey: targetRuntimeSnapshot.targetApiModelKey,
    apiEndpointPath: targetRuntimeSnapshot.targetApiEndpoint.path,
    executedAt: tracked.attempt.completedAt,
    executionAttemptId: String(tracked.attempt._id), startedAt: tracked.attempt.startedAt, completedAt: tracked.attempt.completedAt, durationMs: tracked.attempt.durationMs,
  };

  return {
    standardResult,
    modelExecution,
    rawOutput: standardResult.rawOutput,
    executionAttempt: tracked.attempt,
  };
};
