import { Criterion } from "../../../models/Criteria.js";
import { ExitUserIssue } from "../../../models/ExitUserIssue.js";
import { IssueEvaluation } from "../../../models/IssueEvaluations.js";
import { IssueExpressionDomain } from "../../../models/IssueExpressionDomains.js";
import { privateScenarioFilter, requireScenarioActor } from "../../issues/scenarios/privateScenarioAccess.js";
import { assertUserCanAccessIssue } from "../../issues/shared/queries.js";
import { IssueScenario } from "../../../models/IssueScenarios.js";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { Participation } from "../../../models/Participations.js";

import {
  getOrderedAlternativesDb,
  getOrderedLeafCriteriaDb,
} from "../../issues/ordering/index.js";
import { EVALUATION_STAGES } from "../../decisionPlugins/evaluations/index.js";
import {
  buildExpressionDomainConfigFromLeafCriteriaOrThrow,
  getExpressionDomainFamilyOrThrow,
} from "../../expressionDomains/index.js";

import { createInternalError } from "../../../utils/common/errors.js";
import { toIdString } from "../../../utils/common/ids.js";
import {
  buildCriteriaTreeAdmin,
  buildParticipantExpertPayload,
  formatIssueSnapshotDomain,
  getAdminActionFlags,
  getOwnerActionFlags,
  getIssueStageMeta,
} from "./adminIssueReadPayloads.js";
import {
  buildIssueEvaluationStatsByExpert,
  resolveExpectedEvaluationCellsPerExpert,
} from "./adminIssueProgress.js";
import { loadIssueForAdminDetailOrThrow } from "./adminIssueReadLoaders.js";

const requireParticipationExpertOrThrow = ({ participation, issueId }) => {
  const expert = participation.expert;
  const expertId = expert ? toIdString(expert._id) : null;

  if (!expertId) {
    throw createInternalError("Participation expert id is invalid", {
      field: "participations.expert",
      details: {
        issueId,
        participationId: toIdString(participation._id),
      },
    });
  }

  return {
    expert,
    expertId,
  };
};

const requireExitUserOrThrow = ({ exit, issueId }) => {
  const user = exit.user;
  const userId = user ? toIdString(user._id) : null;

  if (!userId) {
    throw createInternalError("Exit user id is invalid", {
      field: "exits.user",
      details: {
        issueId,
        exitId: toIdString(exit._id),
      },
    });
  }

  return {
    user,
    userId,
  };
};

const buildAdminFinalWeightsMaps = ({ issue, orderedLeafCriteria }) => {
  const rawWeights = issue?.modelParameters?.weights;

  if (rawWeights === undefined) {
    return {
      finalWeightsById: {},
      finalWeightsByName: {},
    };
  }

  if (!rawWeights || typeof rawWeights !== "object" || Array.isArray(rawWeights)) {
    throw createInternalError("Issue modelParameters.weights must be an id-keyed object when present", {
      field: "modelParameters.weights",
      details: {
        issueId: toIdString(issue?._id),
      },
    });
  }

  const finalWeightsById = {};
  const finalWeightsByName = {};

  orderedLeafCriteria.forEach((criterion) => {
    const criterionId = toIdString(criterion._id);
    if (!Object.prototype.hasOwnProperty.call(rawWeights, criterionId)) {
      throw createInternalError("Issue modelParameters.weights is incomplete", {
        field: "modelParameters.weights",
        details: {
          issueId: toIdString(issue?._id),
          criterionId,
        },
      });
    }

    const value = rawWeights[criterionId];
    finalWeightsById[criterionId] = value;
    finalWeightsByName[criterion.name] = value;
  });

  return {
    finalWeightsById,
    finalWeightsByName,
  };
};

export const getIssueAdminDetailPayload = async ({ issueId, userId }) => {
  const issue = await loadIssueForAdminDetailOrThrow({ issueId });
  let scenarioAccess = false;
  if (userId) {
    try {
      requireScenarioActor(userId);
      await assertUserCanAccessIssue({ issue, userId });
      scenarioAccess = true;
    } catch (error) {
      if (error.statusCode !== 403) throw error;
    }
  }
  const normalizedIssueId = toIdString(issue._id);

  const [
    orderedAlternatives,
    orderedLeafCriteria,
    allCriteria,
    participations,
    exits,
    alternativeStageResults,
    scenarios,
    snapshots,
    evaluationDocs,
    weightDocs,
  ] = await Promise.all([
    getOrderedAlternativesDb({
      issueId,
      issueDoc: issue,
      select: "_id name description",
      lean: true,
    }),
    getOrderedLeafCriteriaDb({
      issueId,
      issueDoc: issue,
      select: "_id name description type isLeaf parentCriterion expressionDomain",
      lean: true,
    }),
    Criterion.find({ issue: issueId }).lean(),
    Participation.find({ issue: issueId })
      .populate("expert", "name email role university accountConfirm")
      .lean(),
    ExitUserIssue.find({ issue: issueId, hidden: true })
      .populate("user", "name email role university accountConfirm")
      .lean(),
    IssueStageResult.find({
      issue: issueId,
      stage: EVALUATION_STAGES.ALTERNATIVE_EVALUATION,
    })
      .sort({ consensusPhase: 1 })
      .lean(),
    scenarioAccess ? IssueScenario.find(privateScenarioFilter({ issueId, userId }))
      .sort({ createdAt: -1 })
      .select(
        "_id name targetModel phaseResults.phase phaseResults.source phaseResults.execution createdAt createdBy"
      )
      .populate("targetModel", "name")
      .populate("createdBy", "name email")
      .lean() : Promise.resolve([]),
    IssueExpressionDomain.find({ issue: issueId }).lean(),
    IssueEvaluation.find({
      issue: issueId,
      stage: "alternativeEvaluation",
    })
      .select("expert completed submittedAt updatedAt")
      .lean(),
    IssueEvaluation.find({
      issue: issueId,
      stage: "criteriaWeighting",
    })
      .select("expert completed submittedAt updatedAt")
      .lean(),
  ]);

  const alternativesCount = orderedAlternatives.length;
  const leafCriteriaCount = orderedLeafCriteria.length;

  const expectedPerExpert = await resolveExpectedEvaluationCellsPerExpert();

  const criteriaTree = buildCriteriaTreeAdmin(allCriteria);
  const { finalWeightsById, finalWeightsByName } = buildAdminFinalWeightsMaps({
    issue,
    orderedLeafCriteria,
  });

  const evaluationAggMap = await buildIssueEvaluationStatsByExpert({
    evaluationDocs,
  });

  const weightDocMap = new Map(
    weightDocs.map((weightDoc) => [toIdString(weightDoc.expert), weightDoc])
  );
  const validatedParticipations = participations.map((participation) => ({
    participation,
    ...requireParticipationExpertOrThrow({
      participation,
      issueId: normalizedIssueId,
    }),
  }));
  const validatedExits = exits.map((exit) => ({
    exit,
    ...requireExitUserOrThrow({
      exit,
      issueId: normalizedIssueId,
    }),
  }));

  const exitMap = new Map(
    validatedExits.map(({ exit, user, userId }) => [
      userId,
      {
        hidden: exit.hidden,
        timestamp: exit.timestamp,
        phase: exit.phase,
        stage: exit.stage,
        reason: exit.reason,
        history: exit.history,
        user: {
          id: userId,
          name: user.name,
          email: user.email,
          role: user.role,
          university: user.university,
          accountConfirm: user.accountConfirm,
        },
      },
    ])
  );

  const participantsDetailed = validatedParticipations.map(
    ({ participation, expert, expertId }) => {
    const evaluationStats = evaluationAggMap.get(expertId) || {
      totalDocs: 0,
      submittedDocs: 0,
      draftDocs: 0,
      lastEvaluationAt: null,
      latestStatus: "notSubmitted",
      latestCompleted: false,
      latestSubmittedAt: null,
      latestUpdatedAt: null,
    };
    const weightDoc = weightDocMap.get(expertId) || null;
    const exitInfo = exitMap.get(expertId) || null;

    return {
      expert: buildParticipantExpertPayload(expert, expertId),
      currentParticipant: true,
      invitationStatus: participation.invitationStatus,
      weightsCompleted: participation.weightsCompleted,
      evaluationCompleted: participation.evaluationCompleted,
      weight: participation.weight,
      joinedAt: participation.joinedAt,
      entryPhase: participation.entryPhase,
      entryStage: participation.entryStage,
      progress: {
        status: evaluationStats.latestStatus,
        completed: evaluationStats.latestCompleted === true,
        expectedEvaluationCells: expectedPerExpert,
        totalEvaluationDocs: evaluationStats.totalDocs,
        submittedEvaluationDocs: evaluationStats.submittedDocs || 0,
        draftEvaluationDocs: evaluationStats.draftDocs || 0,
        filledEvaluationDocs:
          evaluationStats.latestCompleted === true ? 1 : 0,
        evaluationProgressPct:
          evaluationStats.latestCompleted === true ? 100 : 0,
        lastEvaluationAt: evaluationStats.lastEvaluationAt,
        submittedAt: evaluationStats.latestSubmittedAt || null,
        updatedAt: evaluationStats.latestUpdatedAt || null,
        hasWeightDoc: !!weightDoc,
        weightDocCompleted: weightDoc?.completed,
        weightDocPhase: weightDoc?.consensusPhase,
        weightDocUpdatedAt: weightDoc?.updatedAt,
      },
      exitInfo,
    };
    }
  );

  const currentParticipantIds = new Set(
    validatedParticipations.map(({ expertId }) => expertId)
  );

  const exitedUsersDetailed = validatedExits
    .filter(
      ({ userId }) => !currentParticipantIds.has(userId)
    )
    .map(({ exit, user, userId }) => ({
      expert: buildParticipantExpertPayload(user, userId),
      currentParticipant: false,
      exitInfo: {
        hidden: exit.hidden,
        timestamp: exit.timestamp,
        phase: exit.phase,
        stage: exit.stage,
        reason: exit.reason,
        history: exit.history,
      },
    }));

  const acceptedExperts = participations.filter(
    (participation) => participation.invitationStatus === "accepted"
  );
  const pendingExperts = participations.filter(
    (participation) => participation.invitationStatus === "pending"
  );
  const declinedExperts = participations.filter(
    (participation) => participation.invitationStatus === "declined"
  );

  const latestAlternativeStageResult = alternativeStageResults.length
    ? alternativeStageResults[alternativeStageResults.length - 1]
    : null;

  const snapshotsSummary = {
    total: snapshots.length,
    numeric: snapshots.filter(
      (domain) => getExpressionDomainFamilyOrThrow(domain.typeKey) === "numeric"
    ).length,
    linguistic: snapshots.filter(
      (domain) => getExpressionDomainFamilyOrThrow(domain.typeKey) === "linguistic"
    ).length,
  };

  const totalSubmittedEvaluationDocs = Array.from(
    evaluationAggMap.values()
  ).reduce((accumulator, row) => accumulator + (row.submittedDocs || 0), 0);
  const totalDraftEvaluationDocs = Array.from(
    evaluationAggMap.values()
  ).reduce((accumulator, row) => accumulator + (row.draftDocs || 0), 0);
  const expressionDomainConfig =
    buildExpressionDomainConfigFromLeafCriteriaOrThrow({
      leafCriteria: orderedLeafCriteria,
      field: "expressionDomain",
    });

  const acceptedExpertsWithWeightsDone = acceptedExperts.filter(
    (item) => item.weightsCompleted
  ).length;

  const acceptedExpertsWithEvaluationsDone = acceptedExperts.filter(
    (item) => item.evaluationCompleted
  ).length;

  return {
    issue: {
      id: toIdString(issue._id),
      name: issue.name,
      description: issue.description,
      active: issue.active,
      currentStage: issue.currentStage,
      currentStageMeta: getIssueStageMeta(issue.currentStage),
      isConsensus: issue.isConsensus,
      simulateConsensus: issue.simulateConsensus === true,
      consensusMaxPhases: issue.consensusMaxPhases,
      consensusThreshold: issue.consensusThreshold,
      creationDate: issue.creationDate,
      closureDate: issue.closureDate,
      owner: issue.ownerId
        ? {
          id: toIdString(issue.ownerId._id),
          name: issue.ownerId.name,
          email: issue.ownerId.email,
          role: issue.ownerId.role,
          accountConfirm: issue.ownerId.accountConfirm,
        }
        : null,
      createdBy: issue.createdBy
        ? {
          id: toIdString(issue.createdBy._id),
          name: issue.createdBy.name,
          email: issue.createdBy.email,
          role: issue.createdBy.role,
          accountConfirm: issue.createdBy.accountConfirm,
        }
        : null,
      model: issue.model
        ? {
          id: toIdString(issue.model._id),
          name: issue.model.name,
          modelKind: issue.model.modelKind,
          evaluationStructureKey: issue.model.evaluationStructureKey,
          supportsConsensus: issue.model.supportsConsensus === true,
          supportsConsensusSimulation:
            issue.model.supportsConsensusSimulation === true,
          requiresHomogeneousExpressionDomains:
            issue.model.requiresHomogeneousExpressionDomains === true,
          isMultiCriteria: issue.model.isMultiCriteria,
          usesExpertWeights: issue.model.usesExpertWeights === true,
          supportedExpressionDomains:
            issue.model.supportedExpressionDomains,
          parameters: issue.model.parameters,
        }
        : null,
      alternatives: orderedAlternatives.map((alternative) => ({
        id: toIdString(alternative._id),
        name: alternative.name,
        description: alternative.description || null,
      })),
      criteria: criteriaTree,
      leafCriteria: orderedLeafCriteria.map((criterion) => ({
        id: toIdString(criterion._id),
        name: criterion.name,
        description: criterion.description || null,
        type: criterion.type,
        expressionDomain: formatIssueSnapshotDomain(criterion.expressionDomain),
      })),
      finalWeights: finalWeightsByName,
      finalWeightsById,
      modelParameters: issue.modelParameters,
      expressionDomainConfig,
      snapshots: snapshotsSummary,
      consensus: {
        rounds: alternativeStageResults.length,
        latestPhase: latestAlternativeStageResult?.consensusPhase ?? null,
        latestConsensusMeasure:
          latestAlternativeStageResult?.result?.standardResult?.consensusMeasure ?? null,
        latestAt:
          latestAlternativeStageResult?.updatedAt ||
          latestAlternativeStageResult?.createdAt ||
          null,
        roundsDetail: alternativeStageResults.map((stageResult) => ({
          phase: stageResult.consensusPhase,
          consensusMeasure: stageResult.result?.standardResult?.consensusMeasure ?? null,
          computedAt: stageResult.updatedAt || stageResult.createdAt || null,
          expertWeights: stageResult.inputSnapshot?.expertWeights || [],
        })),
      },
      scenarios: scenarios.map((scenario) => ({
        id: toIdString(scenario._id),
        name: scenario.name,
        targetModel: scenario.targetModel
          ? {
              id: toIdString(scenario.targetModel),
              name: scenario.targetModel.name ?? null,
            }
          : null,
        phaseResults: (scenario.phaseResults || []).map((phaseResult) => ({
          phase: phaseResult.phase,
          source: {
            stageResult: toIdString(phaseResult.source?.stageResult),
            domainType: phaseResult.source?.domainType ?? null,
          },
          execution: {
            attemptId: toIdString(phaseResult.execution?.attemptId),
            startedAt: phaseResult.execution?.startedAt ?? null,
            completedAt: phaseResult.execution?.completedAt ?? null,
          },
        })),
        createdAt: scenario.createdAt,
        createdBy: scenario.createdBy
          ? {
            id: toIdString(scenario.createdBy._id),
            name: scenario.createdBy.name,
            email: scenario.createdBy.email,
          }
          : null,
      })),
      metrics: {
        totalAlternatives: alternativesCount,
        totalCriteria: allCriteria.length,
        totalLeafCriteria: leafCriteriaCount,
        totalExperts: participations.length,
        acceptedExperts: acceptedExperts.length,
        pendingExperts: pendingExperts.length,
        declinedExperts: declinedExperts.length,
        weightsDoneAccepted: acceptedExpertsWithWeightsDone,
        evaluationsDoneAccepted: acceptedExpertsWithEvaluationsDone,
        expectedEvaluationCellsPerExpert: expectedPerExpert,
        totalFilledEvaluationCells: totalSubmittedEvaluationDocs,
        totalSubmittedEvaluationDocs,
        totalDraftEvaluationDocs,
      },
      ownerActionsState: getOwnerActionFlags({
        issue,
        acceptedExperts: acceptedExperts.length,
        pendingExperts: pendingExperts.length,
        weightsDoneAccepted: acceptedExpertsWithWeightsDone,
        evaluationsDoneAccepted: acceptedExpertsWithEvaluationsDone,
      }),
      adminActionsState: getAdminActionFlags({
        issue,
        acceptedExperts: acceptedExperts.length,
        pendingExperts: pendingExperts.length,
        weightsDoneAccepted: acceptedExpertsWithWeightsDone,
        evaluationsDoneAccepted: acceptedExpertsWithEvaluationsDone,
      }),
      participants: participantsDetailed.sort((a, b) =>
        a.expert.email.localeCompare(
          b.expert.email,
          undefined,
          { sensitivity: "base" }
        )
      ),
      exitedUsers: exitedUsersDetailed.sort((a, b) =>
        a.expert.email.localeCompare(
          b.expert.email,
          undefined,
          { sensitivity: "base" }
        )
      ),
    },
  };
};
