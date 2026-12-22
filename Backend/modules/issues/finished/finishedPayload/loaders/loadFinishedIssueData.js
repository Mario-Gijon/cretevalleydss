import { Alternative } from "../../../../../models/Alternatives.js";
import { Criterion } from "../../../../../models/Criteria.js";
import { IssueEvaluation } from "../../../../../models/IssueEvaluations.js";
import { IssueEvaluationRevision } from "../../../../../models/IssueEvaluationRevisions.js";
import { IssueExpressionDomain } from "../../../../../models/IssueExpressionDomains.js";
import { IssueModel } from "../../../../../models/IssueModels.js";
import { IssueScenario } from "../../../../../models/IssueScenarios.js";
import { IssueResultsAnalysis } from "../../../../../models/IssueResultsAnalyses.js";
import { IssueStageResult } from "../../../../../models/IssueStageResults.js";
import { Participation } from "../../../../../models/Participations.js";
import { ExitUserIssue } from "../../../../../models/ExitUserIssue.js";
import { IssueEvent } from "../../../../../models/IssueEvents.js";

import { privateScenarioFilter } from "../../../scenarios/privateScenarioAccess.js";

const USER_SELECT = "_id name email university";

export const loadFinishedIssueData = async ({ issue, userId }) => {
  const issueId = issue._id;
  const [
    alternatives,
    criteria,
    expressionDomains,
    participations,
    evaluations,
    evaluationRevisions,
    phaseResults,
    compatibleModels,
    scenarios,
    resultsAnalyses,
    exitUsers,
    issueEvents,
  ] = await Promise.all([
    Alternative.find({ issue: issueId }).sort({ position: 1, _id: 1 }).lean(),
    Criterion.find({ issue: issueId }).lean(),
    IssueExpressionDomain.find({ issue: issueId })
      .populate("sourceDomain", "owner")
      .lean(),
    Participation.find({ issue: issueId }).populate("expert", USER_SELECT).lean(),
    IssueEvaluation.find({ issue: issueId })
      .populate("expert", USER_SELECT)
      .sort({ stage: 1, consensusPhase: 1, _id: 1 })
      .lean(),
    IssueEvaluationRevision.find({ issue: issueId })
      .populate("expert", USER_SELECT)
      .sort({ stage: 1, consensusPhase: 1, occurredAt: 1, _id: 1 })
      .lean(),
    IssueStageResult.find({ issue: issueId })
      .sort({ stage: 1, consensusPhase: 1, _id: 1 })
      .lean(),
    IssueModel.find({
      modelKind: "issue",
      visibleInIssueCreation: true,
      "manifestSync.isStale": false,
    }).lean(),
    IssueScenario.find(privateScenarioFilter({ issueId, userId }))
      .populate("createdBy", USER_SELECT)
      .populate("targetModel", "name moreInfoUrl")
      .sort({ createdAt: -1, _id: -1 })
      .lean(),
    IssueResultsAnalysis.find({ issue: issueId, $or: [
      { executionKey: "base", executionType: "base", scenario: null },
      { executionType: "scenario", scenarioOwner: userId, privacyVersion: 1 },
    ] }).lean(),
    ExitUserIssue.find({ issue: issueId })
      .populate("user", USER_SELECT)
      .lean(),
    // This projection only needs participation events. Execution events can
    // contain private scenario evidence and have no place in this view.
    IssueEvent.find({ issue: issueId, entityType: { $nin: ["executionAttempt", "scenario"] } })
      .populate("subjectUser", USER_SELECT)
      .sort({ occurredAt: 1, _id: 1 })
      .lean(),
  ]);

  return {
    alternatives,
    criteria,
    expressionDomains,
    participations,
    evaluations,
    evaluationRevisions,
    phaseResults,
    compatibleModels,
    scenarios,
    resultsAnalyses,
    exitUsers,
    issueEvents,
  };
};
