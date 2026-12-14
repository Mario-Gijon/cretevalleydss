import { validateExpressionDomainEvaluationOrThrow } from "../expressionDomains/validateExpressionDomainEvaluation.js";

const supportsAutomaticMatrixEvaluation = ({ apiModelKey, evaluationStructureKey }) =>
  String(apiModelKey || "").toLowerCase().includes("topsis")
  && evaluationStructureKey === "alternativeCriteriaMatrix";

export const resolveGisObjectiveCellCompatibility = ({
  source,
  domain,
  apiModelKey,
  evaluationStructureKey,
  evaluationMode = "objective",
  referenceOnly = false,
}) => {
  const supportsAutomation = supportsAutomaticMatrixEvaluation({ apiModelKey, evaluationStructureKey });
  const requestedMode = evaluationMode === "expert" ? "expert" : "objective";
  const effectiveMode = !supportsAutomation && !referenceOnly ? "expert" : requestedMode;
  const useObjectiveValues = effectiveMode === "objective" && !referenceOnly;
  const hasNumericContinuousDomain = domain?.typeKey === "numericContinuous";
  const values = (Array.isArray(source?.values) ? source.values : []).map((item) => {
    let reason = null;
    const hasPolicyContract = typeof item?.eligibilityPolicyId === "string"
      || typeof item?.evaluationEligible === "boolean";
    const authorizedValue = hasPolicyContract ? item?.evaluationValue : item?.value;

    if (referenceOnly) {
      reason = "criterion_is_parent";
    } else if (requestedMode === "expert") {
      reason = "expert_evaluation_selected";
    } else if (!supportsAutomation) {
      reason = "unsupported_model_or_structure";
    } else if (!hasNumericContinuousDomain) {
      reason = "numeric_continuous_domain_required";
    } else if (hasPolicyContract && item?.evaluationEligible !== true) {
      reason = item?.evaluationReason || "policy_ineligible";
    } else if (item?.status === "partial_data") {
      reason = "partial_data";
    } else if (item?.status !== "available" || typeof authorizedValue !== "number" || !Number.isFinite(authorizedValue)) {
      reason = "missing_values";
    } else if (source.unit && item.unit && source.unit !== item.unit) {
      reason = "incompatible_units";
    } else {
      try {
        validateExpressionDomainEvaluationOrThrow({ value: authorizedValue, expressionDomain: domain.toObject?.() || domain });
      } catch {
        reason = "value_outside_domain";
      }
    }

    return {
      ...item,
      referenceValue: item?.referenceValue ?? item?.value ?? null,
      evaluationValue: useObjectiveValues ? item?.evaluationValue ?? null : null,
      evaluationEligible: hasPolicyContract ? item?.evaluationEligible === true : item?.status === "available",
      autoEvaluation: reason === null,
      reason,
    };
  });
  const autoEvaluation = values.length > 0 && values.every((item) => item.autoEvaluation);
  const reason = autoEvaluation
    ? null
    : values.find((item) => item.reason)?.reason || "missing_values";

  return {
    ...source,
    evaluationMode: effectiveMode,
    referenceOnly: referenceOnly === true,
    values,
    autoEvaluation,
    reason,
  };
};
