import { getLeafCriteria } from "../../../utils/criteria.utils";

export const DECISION_INPUT_VERSION = 2;

export const isObjectiveExecutionEnabled = () =>
  import.meta.env.VITE_OBJECTIVE_DECISION_V2_ENABLED === "true";

export function isObjectiveReviewEnabled() {
  if (isObjectiveExecutionEnabled()) return true;
  if (!import.meta.env.DEV || typeof window === "undefined") return false;
  return ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)
    && new URLSearchParams(window.location.search).get("objectiveReview") === "1";
}

export const requiresPreferenceDomain = (criterion) => criterion?.evaluationMode !== "objective";

export function requiresIssueExperts({ inputContractVersion, criteria, usesExpertWeights, criteriaWeightingConfig }) {
  return inputContractVersion !== DECISION_INPUT_VERSION
    || getLeafCriteria(criteria).some(requiresPreferenceDomain)
    || usesExpertWeights
    || criteriaWeightingConfig?.source === "experts"
    || /^expert/i.test(criteriaWeightingConfig?.mode || "");
}

// Keep identities and source references intact when a leaf becomes a parent.
export function normalizeDecisionCriteria(nodes = []) {
  return nodes.map((node) => {
    const rest = { ...node };
    delete rest.gisEvaluationMode;
    delete rest.evaluationMode;
    const children = normalizeDecisionCriteria(node.children ?? []);
    return {
      ...rest, children,
      ...(children.length ? {} : {
        evaluationMode: node.gisSource && node.evaluationMode === "objective" ? "objective" : "expert",
      }),
    };
  });
}

// Conversion is an explicit user action. The original tree and domains can be restored.
export function adaptLegacyDecisionCriteria(nodes = []) {
  return normalizeDecisionCriteria(nodes.map((node) => ({
    ...node,
    evaluationMode: node.gisSource && node.gisEvaluationMode === "objective" ? "objective" : "expert",
    children: adaptLegacyDecisionCriteria(node.children ?? []),
  })));
}

export function setDecisionModes(nodes, modes) {
  return normalizeDecisionCriteria(nodes.map((node) => ({
    ...node,
    ...(modes.has(node.id) && !node.children?.length && node.gisSource
      ? { evaluationMode: modes.get(node.id) } : {}),
    children: setDecisionModes(node.children ?? [], modes),
  })));
}

export function getDecisionDomainLeaves(criteria, version) {
  const leaves = getLeafCriteria(criteria);
  return version === DECISION_INPUT_VERSION ? leaves.filter(requiresPreferenceDomain) : leaves;
}

export function decisionDomainConfig(config, criteria, version) {
  if (version !== DECISION_INPUT_VERSION) return config;
  const leaves = getDecisionDomainLeaves(criteria, version);
  if (!leaves.length) return null;
  if (config?.mode !== "byCriterion") return config;
  const names = new Set(leaves.map((leaf) => leaf.name));
  return {
    ...config,
    domainsByCriterion: Object.fromEntries(
      Object.entries(config.domainsByCriterion ?? {}).filter(([name]) => names.has(name))
    ),
  };
}

export function decisionVerificationMatches(result, { version, modelId, criteria }) {
  const leaves = getLeafCriteria(criteria);
  const modes = new Map(leaves.map((leaf) => [leaf.id, leaf.evaluationMode]));
  return result?.contractVersion === DECISION_INPUT_VERSION
    && result.draftVersion === version
    && String(result.modelId ?? "") === String(modelId ?? "")
    && Array.isArray(result.criteria) && result.criteria.length === modes.size
    && new Set(result.criteria.map((item) => item.criterionId)).size === modes.size
    && result.criteria.every((item) => modes.has(item.criterionId) && modes.get(item.criterionId) === item.requestedMode);
}
