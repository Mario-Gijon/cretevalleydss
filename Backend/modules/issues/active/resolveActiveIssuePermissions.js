import { ISSUE_STAGES } from "../shared/issueStages.js";
import { ACTIVE_ACTION_META, ACTIVE_STATUS_META } from "./activeIssueUiCatalog.js";

export const resolveActiveIssuePermissions = ({
  stage,
  stageMeta,
  isIssueOwner,
  hasPending,
  totalAccepted,
  completedWeightEvaluations,
  completedAlternativeEvaluations,
  acceptedUserParticipation,
  requiresAlternativeEvaluations = true,
}) => {
  const allWeightsDone =
    totalAccepted > 0 && completedWeightEvaluations === totalAccepted;
  const allEvalsDone =
    totalAccepted > 0 && completedAlternativeEvaluations === totalAccepted;

  const waitingOwner =
    !isIssueOwner &&
    !hasPending &&
    ((stage === ISSUE_STAGES.WEIGHTS_FINISHED && allWeightsDone) ||
      (stage === ISSUE_STAGES.ALTERNATIVE_EVALUATION && allEvalsDone));

  const canComputeWeights =
    stage === ISSUE_STAGES.WEIGHTS_FINISHED &&
    isIssueOwner &&
    !hasPending &&
    totalAccepted > 0 &&
    allWeightsDone;

  const canResolveIssue =
    stage === ISSUE_STAGES.ALTERNATIVE_EVALUATION &&
    isIssueOwner &&
    (!requiresAlternativeEvaluations || (!hasPending && totalAccepted > 0 && allEvalsDone));

  const canEvaluateWeights =
    stage === ISSUE_STAGES.CRITERIA_WEIGHTING &&
    acceptedUserParticipation !== undefined &&
    !acceptedUserParticipation.weightsCompleted;

  const canEvaluateAlternatives =
    stage === ISSUE_STAGES.ALTERNATIVE_EVALUATION &&
    requiresAlternativeEvaluations &&
    acceptedUserParticipation !== undefined &&
    !acceptedUserParticipation.evaluationCompleted;

  const waitingExperts =
    (hasPending && stage !== ISSUE_STAGES.FINISHED) ||
    (!waitingOwner &&
      !canResolveIssue &&
      !canComputeWeights &&
      !canEvaluateWeights &&
      !canEvaluateAlternatives &&
      stage !== ISSUE_STAGES.FINISHED);

  const statusFlags = {
    canEvaluateWeights,
    canComputeWeights,
    canEvaluateAlternatives,
    canResolveIssue,
    waitingOwner,
    waitingExperts,
  };

  const actions = [];
  if (canResolveIssue) actions.push(ACTIVE_ACTION_META.resolveIssue);
  if (canComputeWeights) actions.push(ACTIVE_ACTION_META.computeWeights);
  if (canEvaluateWeights) actions.push(ACTIVE_ACTION_META.evaluateWeights);
  if (canEvaluateAlternatives) {
    actions.push(ACTIVE_ACTION_META.evaluateAlternatives);
  }

  actions.sort((a, b) => a.sortPriority - b.sortPriority);

  const nextAction = actions[0] ?? null;
  let statusLabel = stageMeta.label;
  let statusKey = stage;

  if (stage !== ISSUE_STAGES.FINISHED) {
    if (waitingOwner) {
      statusLabel = ACTIVE_STATUS_META.waitingOwner.label;
      statusKey = ACTIVE_STATUS_META.waitingOwner.key;
    } else if (nextAction) {
      statusLabel = nextAction.label;
      statusKey = nextAction.key;
    } else {
      statusLabel = ACTIVE_STATUS_META.waitingExperts.label;
      statusKey = ACTIVE_STATUS_META.waitingExperts.key;
    }
  }

  return {
    canComputeWeights,
    canResolveIssue,
    canEvaluateWeights,
    canEvaluateAlternatives,
    waitingOwner,
    waitingExperts,
    statusFlags,
    actions,
    nextAction,
    statusLabel,
    statusKey,
  };
};
