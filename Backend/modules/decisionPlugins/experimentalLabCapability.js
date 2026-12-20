// Each supported contract has a fixed service route. Manifest data cannot select a URL.
export const TOPSIS_NUMERIC_WEIGHTS = Object.freeze({
  version: 1, contract: "topsisNumericWeightsV1",
});

export function normalizeExperimentalLabCapability(value, { modelKind, evaluationStructureKey, usesCriteriaWeights } = {}) {
  if (value == null) return null;
  if (typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 2
    || value.version !== 1 || value.contract !== TOPSIS_NUMERIC_WEIGHTS.contract
    || modelKind !== "issue" || evaluationStructureKey !== "alternativeCriteriaMatrix"
    || usesCriteriaWeights !== true) {
    throw new TypeError("Invalid experimentalLabCapability declaration.");
  }
  return { ...TOPSIS_NUMERIC_WEIGHTS };
}

export const hasNumericWeightsLab = (capability) => capability?.version === 1
  && capability?.contract === TOPSIS_NUMERIC_WEIGHTS.contract
  && Object.keys(capability).length === 2;
