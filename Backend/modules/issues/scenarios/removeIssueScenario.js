import { ownsScenario, requireScenarioActor } from "./privateScenarioAccess.js";
import { IssueScenario } from "../../../models/IssueScenarios.js";
import { IssueResultsAnalysis } from "../../../models/IssueResultsAnalyses.js";
import {
  assertUserCanAccessIssue,
  getIssueByIdOrThrow,
} from "../shared/queries.js";
import {
  createBadRequestError,
  createForbiddenError,
  createNotFoundError,
} from "../../../utils/common/errors.js";
import { isValidObjectIdLike } from "../../../utils/common/mongoose.js";

export const removeIssueScenario = async ({ scenarioId, userId }) => {
  if (!scenarioId || !isValidObjectIdLike(scenarioId)) {
    throw createBadRequestError("Valid scenario id is required", {
      field: "scenarioId",
    });
  }

  const scenario = await IssueScenario.findOne({ _id: scenarioId, createdBy: requireScenarioActor(userId) })
    .select("_id issue createdBy").lean();
  if (!scenario) {
    throw createNotFoundError("Scenario not found", {
      field: "scenarioId",
    });
  }

  const issue = await getIssueByIdOrThrow(scenario.issue, {
    select: "ownerId active",
    lean: true,
  });

  await assertUserCanAccessIssue({
    issue,
    userId,
    message: "Not authorized to delete this scenario",
  });

  if (!ownsScenario(scenario, userId)) {
    throw createForbiddenError("Not authorized to delete this scenario");
  }

  await Promise.all([
    IssueResultsAnalysis.deleteMany({ issue: scenario.issue, scenario: scenario._id,
      executionType: "scenario", $or: [{ scenarioOwner: userId }, { scenarioOwner: null }] }),
    IssueScenario.deleteOne({ _id: scenario._id, issue: scenario.issue, createdBy: userId }),
  ]);
};
