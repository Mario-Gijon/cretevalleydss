import { validateExpressionDomainEvaluationOrThrow } from "../expressionDomains/validateExpressionDomainEvaluation.js";

const supportsAutomaticMatrixEvaluation = ({ apiModelKey, evaluationStructureKey }) =>
  String(apiModelKey || "").toLowerCase().includes("topsis")
  && evaluationStructureKey === "alternativeCriteriaMatrix";

export const resolveGisObjectiveCellCompatibility = ({
  source,
  domain,
  apiModelKey,
  evaluationStructureKey,
}) => {
  const supportsAutomation = supportsAutomaticMatrixEvaluation({ apiModelKey, evaluationStructureKey });
  const hasNumericContinuousDomain = domain?.typeKey === "numericContinuous";
  const values = (Array.isArray(source?.values) ? source.values : []).map((item) => {
    let reason = null;

    if (!supportsAutomation) {
      reason = "unsupported_model_or_structure";
    } else if (!hasNumericContinuousDomain) {
      reason = "numeric_continuous_domain_required";
    } else if (item?.status === "partial_data") {
      reason = "partial_data";
    } else if (item?.status !== "available" || typeof item?.value !== "number" || !Number.isFinite(item.value)) {
      reason = "missing_values";
    } else if (source.unit && item.unit && source.unit !== item.unit) {
      reason = "incompatible_units";
    } else {
      try {
        validateExpressionDomainEvaluationOrThrow({ value: item.value, expressionDomain: domain.toObject?.() || domain });
      } catch {
        reason = "value_outside_domain";
      }
    }

    return { ...item, autoEvaluation: reason === null, reason };
  });
  const autoEvaluation = values.length > 0 && values.every((item) => item.autoEvaluation);
  const reason = autoEvaluation
    ? null
    : values.find((item) => item.reason)?.reason || "missing_values";

  return { ...source, values, autoEvaluation, reason };
};
