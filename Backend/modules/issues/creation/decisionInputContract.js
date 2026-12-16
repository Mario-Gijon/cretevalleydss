import { createBadRequestError } from "../../../utils/common/errors.js";

export const DECISION_INPUT_CONTRACT_VERSION = 2;

export function resolveDecisionInputVersionOrThrow(value) {
  if (value === undefined) return null;
  if (value !== DECISION_INPUT_CONTRACT_VERSION) {
    throw createBadRequestError("Unsupported decision input contract version.", {
      code: "DECISION_INPUT_VERSION_UNSUPPORTED", field: "inputContractVersion",
    });
  }
  return value;
}

export function validateCriterionModeOrThrow({ node, children, gisSource, field }) {
  const mode = node.evaluationMode;
  if (node.gisEvaluationMode !== undefined
    || ["objective", "measurements", "value", "unit", "evaluationEligible"].some((key) => Object.hasOwn(node, key))) {
    throw createBadRequestError("Criterion values and legacy modes cannot be supplied in the new contract.", {
      code: "DECISION_INPUT_INVALID", field,
    });
  }
  if (children.length) {
    if (mode !== undefined && mode !== null) {
      throw createBadRequestError("Only leaf criteria have an evaluation mode.", { field });
    }
    return undefined;
  }
  if (!["objective", "expert"].includes(mode) || (mode === "objective" && !gisSource)) {
    throw createBadRequestError("A leaf requires an explicit mode and objective criteria require a GIS source.", {
      code: "DECISION_INPUT_MODE_INVALID", field,
    });
  }
  return mode;
}

export function collectDecisionInputLeaves(nodes = []) {
  return nodes.flatMap((node) => node.children?.length ? collectDecisionInputLeaves(node.children) : [node]);
}
