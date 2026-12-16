import { sortDocsByPositionId } from "../shared/ordering.js";
import { toIdString } from "../../../utils/common/ids.js";
import { createInternalError } from "../../../utils/common/errors.js";
import { decorateCriteriaTree } from "../shared/criteriaTree.js";
import { ACTIVE_STAGE_META, ACTIVE_STATUS_KEYS } from "./activeIssueUiCatalog.js";
import { buildDeadlineInfo } from "./buildActiveDeadlineInfo.js";
import { buildActiveWorkflowSteps } from "./buildActiveWorkflowSteps.js";
import { ISSUE_STAGES } from "../shared/issueStages.js";
import {
  buildActiveParticipationSummary,
} from "./buildActiveParticipationSummary.js";
import { resolveActiveIssuePermissions } from "./resolveActiveIssuePermissions.js";
import {
  buildActiveCriteriaView,
} from "./buildActiveCriteriaView.js";
import { buildActiveCriteriaWeights } from "./buildActiveCriteriaWeights.js";

const ALTERNATIVE_CONSENSUS_UI_STAGE = "alternativeConsensus";

export const buildActiveIssueView = ({
  issue,
  userId,
  ownedIssueIdSet,
  issueParticipations,
  issueAlternativeDocs,
  issueCriteriaDocs,
  consensusHistoryRounds,
}) => {
  const issueId = toIdString(issue._id);
  const ownerId = toIdString(issue.ownerId);
  const isIssueOwner = ownerId === userId || ownedIssueIdSet.has(issueId);
  const stage = issue.currentStage;
  const consensusCurrentPhase = issue.consensusPhase;
  const deadline = buildDeadlineInfo(issue.closureDate);
  const getAlternativePositionOrThrow = (alternative) => {
    if (Number.isInteger(alternative?.position) && alternative.position >= 0) {
      return alternative.position;
    }

    throw createInternalError("Alternative is missing a valid position", {
      field: "alternative.position",
      details: {
        issueId,
        alternativeId: toIdString(alternative?._id),
      },
    });
  };

  const orderedAlternativeDocs = sortDocsByPositionId(
    issueAlternativeDocs,
    getAlternativePositionOrThrow
  );
  const alternatives = orderedAlternativeDocs.map((alternative) => ({
    id: toIdString(alternative._id),
    name: alternative.name,
    description: alternative.description || null,
  }));

  const participationSummary = buildActiveParticipationSummary({
    issueParticipations,
    userId,
    isIssueOwner,
    stage,
  });

  const { criteriaTree, orderedLeafCriteria, expressionDomainConfig } =
    buildActiveCriteriaView({
      issue,
      issueCriteriaDocs,
    });

  const { criteriaWeightsById, criteriaWeightsByName } =
    buildActiveCriteriaWeights({
      issue,
      orderedLeafCriteria,
      issueId,
    });

  decorateCriteriaTree(criteriaTree, criteriaWeightsById);

  const uiStage =
    stage === ISSUE_STAGES.ALTERNATIVE_EVALUATION &&
    issue.isConsensus &&
    issue.consensusPhase > 0
      ? ALTERNATIVE_CONSENSUS_UI_STAGE
      : stage;

  const stageMeta = ACTIVE_STAGE_META[uiStage];

  if (!stageMeta) {
    throw createInternalError("Unsupported active issue stage", {
      field: "currentStage",
      details: {
        issueId,
        stage,
      },
    });
  }

  const permissions = resolveActiveIssuePermissions({
    stage,
    stageMeta,
    isIssueOwner,
    hasPending: participationSummary.hasPending,
    totalAccepted: participationSummary.totalAccepted,
    completedWeightEvaluations: participationSummary.completedWeightEvaluations,
    completedAlternativeEvaluations:
      participationSummary.completedAlternativeEvaluations,
    acceptedUserParticipation: participationSummary.acceptedUserParticipation,
    requiresAlternativeEvaluations: issue.inputContractVersion !== 2
      || issue.requiresAlternativeEvaluations !== false,
  });

  const taskItems = permissions.actions.map((action) => ({
    issueId,
    issueName: issue.name,
    stage,
    role: action.role,
    severity: action.severity,
    actionKey: action.key,
    actionLabel: action.label,
    sortPriority: action.sortPriority,
    deadline,
  }));

  const workflowSteps = buildActiveWorkflowSteps({
    hasAlternativeConsensus: issue.isConsensus,
  });

  return {
    taskItems,
    issueView: {
      id: issueId,
      name: issue.name,
      hasGeographicAlternatives: (issue.gisIntegration?.alternatives || []).length > 0,
      createdBy: issue.createdBy.email,
      owner: issue.ownerId.email,
      description: issue.description,
      model: issue.model,
      usesExpertWeights: issue.model?.usesExpertWeights === true,
      criteriaWeightsStructureKey: issue.criteriaWeightsStructureKey,
      criteriaWeightingLevel: issue.criteriaWeightingLevel ?? "leaf",
      criteriaWeightingSourceWeights: issue.criteriaWeightingSourceWeights ?? null,
      evaluationStructureKey: issue.evaluationStructureKey,
      isConsensus: issue.isConsensus,
      supportsConsensus: issue.supportsConsensus,
      simulateConsensus: issue.simulateConsensus,
      supportsConsensusSimulation: issue.model.supportsConsensusSimulation,
      currentStage: stage,
      ...(issue.isConsensus && {
        consensusMaxPhases: issue.consensusMaxPhases,
        consensusThreshold: issue.consensusThreshold,
        consensusCurrentPhase,
      }),
      creationDate: issue.creationDate,
      createdAt: issue.createdAt,
      closureDate: issue.closureDate,
      isIssueOwner,
      isExpert: participationSummary.isExpertAccepted,
      role: participationSummary.role,
      alternatives,
      criteria: criteriaTree,
      evaluated: participationSummary.evaluated,
      totalExperts: participationSummary.totalExperts,
      participatedExperts: participationSummary.participatedExperts,
      pendingExperts: participationSummary.pendingExperts,
      notAcceptedExperts: participationSummary.notAcceptedExperts,
      acceptedButNotEvaluatedExperts:
        participationSummary.acceptedButNotEvaluatedExperts,
      expertParticipants: participationSummary.expertParticipants,
      statusFlags: permissions.statusFlags,
      progress: {
        weightsDone: participationSummary.completedWeightEvaluations,
        evalsDone: participationSummary.completedAlternativeEvaluations,
        totalAccepted: participationSummary.totalAccepted,
      },
      finalWeights: criteriaWeightsByName,
      consensusHistory: consensusHistoryRounds,
      consensusRounds: consensusHistoryRounds,
      modelParameters: issue.modelParameters,
      expressionDomainConfig,
      myParticipation: participationSummary.myParticipation
        ? {
            invitationStatus:
              participationSummary.myParticipation.invitationStatus,
            weightsCompleted:
              participationSummary.myParticipation.weightsCompleted,
            evaluationCompleted:
              participationSummary.myParticipation.evaluationCompleted,
            joinedAt: participationSummary.myParticipation.joinedAt,
          }
        : null,
      actions: permissions.actions,
      nextAction: permissions.nextAction,
      ui: {
        stage: uiStage,
        stageLabel: stageMeta.label,
        stageColorKey: stageMeta.colorKey,
        statusKey: permissions.statusKey,
        statusLabel: permissions.statusLabel,
        deadline,
        criteriaWeightsStructureKey: issue.criteriaWeightsStructureKey,
        evaluationStructureKey: issue.evaluationStructureKey,
        hasCriteriaWeighting:
          stage === ISSUE_STAGES.CRITERIA_WEIGHTING ||
          stage === ISSUE_STAGES.WEIGHTS_FINISHED,
        hasAlternativeConsensus: issue.isConsensus,
        workflowSteps,
        permissions: {
          evaluateWeights: permissions.canEvaluateWeights,
          evaluateAlternatives: permissions.canEvaluateAlternatives,
          computeWeights: permissions.canComputeWeights,
          resolveIssue: permissions.canResolveIssue,
          waitingOwner: permissions.waitingOwner,
          waitingExperts:
            permissions.statusKey === ACTIVE_STATUS_KEYS.WAITING_EXPERTS,
        },
        modelParameters: issue.modelParameters,
      },
    },
  };
};
