import { IssueStageResult } from "../../models/IssueStageResults.js";
import { getOrderedLeafCriteriaDb } from "../issues/shared/ordering.js";
import { getStageStandardResult } from "../issues/stageResults/stageResultContract.js";
import { toIdString } from "../../utils/common/ids.js";
import { createInternalError } from "../../utils/common/errors.js";

// This read-only view contains the saved result and no expert submissions.
export async function serializeGisDecisionResult({ issue, alternatives }) {
  if (issue.inputContractVersion !== 2 || issue.active !== false || issue.currentStage !== "finished") return null;
  const [stage, criteria] = await Promise.all([
    IssueStageResult.findOne({ issue: issue._id, stage: "alternativeEvaluation", consensusPhase: issue.consensusPhase }).lean(),
    getOrderedLeafCriteriaDb({ issueId: issue._id, issueDoc: issue, select: "_id name type isLeaf parentCriterion evaluationMode" }),
  ]);
  const ranking = getStageStandardResult(stage).rankedAlternatives;
  const discriminates = stage?.result?.rawOutput?.discriminates;
  const alternativeIds = new Set(alternatives.map((item) => item.id));
  const valid = Array.isArray(ranking) && ranking.length === alternativeIds.size
    && new Set(ranking.map((item) => item.alternativeId)).size === alternativeIds.size
    && ranking.every((item) => alternativeIds.has(item.alternativeId)
      && Number.isFinite(item.score) && Number.isInteger(item.rank) && item.rank > 0);
  if (!valid) throw createInternalError("The saved decision result is incomplete.", { field: "rankedAlternatives" });
  const sources = new Map((issue.gisIntegration?.criteria || []).map((item) => [toIdString(item.criterion), item]));
  return {
    version: 1,
    ...(typeof discriminates === "boolean" ? { discriminates } : {}),
    ranking: ranking.map(({ alternativeId, name, score, rank }) => ({ alternativeId, name, score, rank })),
    criteria: criteria.map((criterion) => {
      const id = toIdString(criterion._id);
      const weight = issue.modelParameters?.weights?.[id];
      if (!Number.isFinite(weight)) throw createInternalError("The saved criterion weight is invalid.", { field: "weights" });
      return { id, name: criterion.name, type: criterion.type, evaluationMode: criterion.evaluationMode,
        unit: sources.get(id)?.unit || null, weight };
    }),
  };
}
