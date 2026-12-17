import { IssueEvaluation } from "../../../models/IssueEvaluations.js";
import { IssueEvaluationRevision } from "../../../models/IssueEvaluationRevisions.js";

export const cloneSerializable = (value) => JSON.parse(JSON.stringify(value));

export const findStoredEvaluation = async ({
  issueId,
  userId,
  stage,
  consensusPhase,
  session = null,
}) => {
  return IssueEvaluation.findOne({
    issue: issueId,
    expert: userId,
    stage,
    consensusPhase,
  }).session(session);
};

const findLatestRevision = async ({
  issueId,
  userId,
  stage,
  consensusPhase,
  session = null,
}) => {
  return IssueEvaluationRevision.findOne({
    issue: issueId,
    expert: userId,
    stage,
    consensusPhase,
  })
    .sort({ occurredAt: -1, _id: -1 })
    .session(session);
};

export const findAuthoritativeCurrentEvaluation = async ({
  issueId,
  userId,
  stage,
  consensusPhase,
  allowSystemGenerated = false,
  session = null,
}) => {
  const evaluation = await findStoredEvaluation({
    issueId,
    userId,
    stage,
    consensusPhase,
    session,
  });

  if (!evaluation) {
    return null;
  }

  const latestRevision = await findLatestRevision({
    issueId,
    userId,
    stage,
    consensusPhase,
    session,
  });

  // Evaluations created before immutable revisions were introduced are
  // historical expert-owned state and remain authoritative. When revision
  // evidence exists, it distinguishes user work from generated suggestions.
  if (!latestRevision || latestRevision.actorType === "user") {
    return evaluation;
  }

  if (
    allowSystemGenerated === true &&
    latestRevision?.actorType === "system" &&
    latestRevision.action === "generated"
  ) {
    return evaluation;
  }

  return null;
};

export const findPreviousCompletedEvaluation = async ({
  issueId,
  userId,
  stage,
  consensusPhase,
  structureKey,
  session = null,
}) => {
  if (!Number.isInteger(consensusPhase) || consensusPhase <= 0) {
    return null;
  }

  const previousConsensusPhase = consensusPhase - 1;
  const previousEvaluation = await findStoredEvaluation({
    issueId,
    userId,
    stage,
    consensusPhase: previousConsensusPhase,
    session,
  });

  if (!previousEvaluation?.completed) {
    return null;
  }

  const submittedRevision = await IssueEvaluationRevision.findOne({
    issue: issueId,
    evaluation: previousEvaluation._id,
    expert: userId,
    stage,
    consensusPhase: previousConsensusPhase,
    action: "submitted",
    structureKey,
  }).session(session);

  return submittedRevision ? previousEvaluation : null;
};

export const upsertIssueEvaluation = async ({
  issueId,
  userId,
  stage,
  consensusPhase,
  payload,
  completed,
  submittedAt,
  session = null,
}) => {
  return IssueEvaluation.findOneAndUpdate(
    {
      issue: issueId,
      expert: userId,
      stage,
      consensusPhase,
    },
    {
      $set: {
        payload,
        completed,
        submittedAt,
      },
    },
    {
      upsert: true,
      returnDocument: "after",
      setDefaultsOnInsert: true,
      session,
    }
  );
};

/**
 * Persists one user evaluation operation. The IssueEvaluation remains the
 * mutable projection while IssueEvaluationRevision is immutable evidence for
 * this exact operation. Callers that require atomicity must provide a Mongo
 * transaction session.
 */
export const persistIssueEvaluationOperation = async ({
  issueId,
  userId,
  actorId,
  actorType = "user",
  sourceExecutionAttempt = null,
  stage,
  consensusPhase,
  action,
  structureKey,
  rawPayload,
  normalizedPayload,
  decisionContext,
  completed,
  submittedAt,
  occurredAt,
  correlationId,
  session = null,
}) => {
  const evaluation = await upsertIssueEvaluation({
    issueId,
    userId,
    stage,
    consensusPhase,
    payload: normalizedPayload,
    completed,
    submittedAt,
    session,
  });

  const previousRevision = await findLatestRevision({
    issueId,
    userId,
    stage,
    consensusPhase,
    session,
  });

  const [revision] = await IssueEvaluationRevision.create(
    [
      {
        issue: issueId,
        evaluation: evaluation._id,
        expert: userId,
        actorType,
        actorUser: actorType === "user" ? actorId : null,
        stage,
        consensusPhase,
        action,
        structureKey,
        rawPayload: cloneSerializable(rawPayload),
        normalizedPayload: cloneSerializable(normalizedPayload),
        decisionContext: cloneSerializable(decisionContext),
        previousRevision: previousRevision?._id ?? null,
        submittedAt,
        occurredAt,
        correlationId,
        sourceExecutionAttempt,
        schemaVersion: 1,
      },
    ],
    { session }
  );

  return {
    evaluation,
    revision,
  };
};
