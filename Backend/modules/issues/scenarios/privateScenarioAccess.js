import { createForbiddenError } from "../../../utils/common/errors.js";
import { sameId, toIdString } from "../../../utils/common/ids.js";
import { isValidObjectIdLike } from "../../../utils/common/mongoose.js";

// The caller supplies the identity attached by requireToken, never a request body owner.
export function requireScenarioActor(userId) {
  const id = toIdString(userId);
  if (!id || !isValidObjectIdLike(id)) throw createForbiddenError("A valid scenario actor is required");
  return id;
}

export function privateScenarioFilter({ issueId, userId }) {
  const actor = requireScenarioActor(userId);
  if (!isValidObjectIdLike(issueId)) throw createForbiddenError("A valid issue is required");
  return { issue: issueId, createdBy: actor };
}

export function ownsScenario(scenario, userId) {
  const actor = requireScenarioActor(userId);
  const owner = toIdString(scenario?.createdBy);
  return Boolean(owner && isValidObjectIdLike(owner) && sameId(owner, actor));
}

// Older TOPSIS scenarios could reuse another user's result. Keep the result
// values while removing private source identifiers from any projection.
export function redactScenarioReferences(value) {
  if (Array.isArray(value)) return value.map(redactScenarioReferences);
  if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key, child]) => !((key === "source" || key === "reuse") && child?.kind === "scenario"))
    .map(([key, child]) => [key, redactScenarioReferences(child)]));
}
