import { ownsScenario, requireScenarioActor } from "./privateScenarioAccess.js";
import { assertUserCanAccessIssue } from "../shared/queries.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { createForbiddenError } from "../../../utils/common/errors.js";
import { IssueScenario } from "../../../models/IssueScenarios.js";
import { markExecutionApplied, markExecutionApplicationFailed } from "../modelExecution/index.js";

const clone = (value) => JSON.parse(JSON.stringify(value));

export async function persistScenarioRuns({ fields, runs, actorId }) {
  const actor = requireScenarioActor(actorId);
  if (!ownsScenario(fields, actor)) throw createForbiddenError("Scenario owner must match the authenticated actor");
  await assertUserCanAccessIssue({ issueId: fields.issue, userId: actor });
  const attemptIds = runs.map(({ executionAttempt }) => executionAttempt?._id);
  if (!attemptIds.length || attemptIds.some((id) => !id)) throw createForbiddenError("Scenario execution evidence is required");
  const ownedAttempts = await IssueExecutionAttempt.find({
    _id: { $in: attemptIds }, issue: fields.issue, scope: "scenario",
    actorType: "user", actorUser: actor, status: "succeeded",
  }).select("_id").lean();
  if (new Set(ownedAttempts.map((attempt) => String(attempt._id))).size !== attemptIds.length) {
    throw createForbiddenError("Scenario execution evidence does not belong to this actor");
  }
  let scenario;
  try {
    scenario = await IssueScenario.create({
      ...fields,
      phaseResults: runs.map(({ context, requestSnapshot, standardResult, modelExecution, rawOutput, executionAttempt, provenance }) => ({
        phase: context.evaluationPhase,
        source: { stageResult: context.stageResultId, domainType: context.domainType },
        requestSnapshot: clone(requestSnapshot),
        result: { standardResult: clone(standardResult), modelExecution: clone(modelExecution), rawOutput: clone(rawOutput) },
        execution: { attemptId: executionAttempt._id, startedAt: executionAttempt.startedAt, completedAt: executionAttempt.completedAt },
        ...(provenance ? { provenance } : {}),
      })),
    });
  } catch (error) {
    if (error?.code === 11000 && fields._id) {
      const existing = await IssueScenario.findOne({ _id: fields._id, issue: fields.issue, createdBy: actor });
      if (existing && runs.every(({ executionAttempt }) => existing.phaseResults.some(
        (phase) => String(phase.execution.attemptId) === String(executionAttempt._id)
      ))) scenario = existing;
    }
    if (scenario) {
      await Promise.all(runs.map(({ executionAttempt }) => markExecutionApplied({
        attemptId: executionAttempt._id, entityType: "scenario", entityId: scenario._id, resultSnapshot: scenario.toObject(),
      })));
      return scenario;
    }
    await Promise.allSettled(runs.map(({ executionAttempt }) =>
      markExecutionApplicationFailed({ attemptId: executionAttempt._id, error })));
    throw error;
  }
  await Promise.all(runs.map(({ executionAttempt }) => markExecutionApplied({
    attemptId: executionAttempt._id, entityType: "scenario", entityId: scenario._id, resultSnapshot: scenario.toObject(),
  })));
  return scenario;
}
