import { IssueScenario } from "../../../models/IssueScenarios.js";
import { markExecutionApplied, markExecutionApplicationFailed } from "../modelExecution/index.js";

const clone = (value) => JSON.parse(JSON.stringify(value));

export async function persistScenarioRuns({ fields, runs }) {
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
      const existing = await IssueScenario.findOne({ _id: fields._id, issue: fields.issue });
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
