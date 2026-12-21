// Each supported contract has a fixed service route. Manifest data cannot select a URL.
export const TOPSIS_NUMERIC_WEIGHTS = Object.freeze({
  version: 1, contract: "topsisNumericWeightsV1",
});
export const VIKOR_NUMERIC_WEIGHTS = Object.freeze({
  version: 1, contract: "vikorNumericWeightsV1",
});
export const WASPAS_EXPERIMENTS = Object.freeze({ version: 1, contract: "waspasNumericExperimentsV1" });

export function normalizeExperimentalLabCapability(value, { modelKind, evaluationStructureKey, usesCriteriaWeights, apiModelKey } = {}) {
  if (value == null) return null;
  const supported = value?.contract === TOPSIS_NUMERIC_WEIGHTS.contract
    ? TOPSIS_NUMERIC_WEIGHTS : apiModelKey === "vikor" && value?.contract === VIKOR_NUMERIC_WEIGHTS.contract
      ? VIKOR_NUMERIC_WEIGHTS : apiModelKey === "waspas" && value?.contract === WASPAS_EXPERIMENTS.contract
        ? WASPAS_EXPERIMENTS : null;
  if (typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 2
    || value.version !== 1 || !supported
    || modelKind !== "issue" || evaluationStructureKey !== "alternativeCriteriaMatrix"
    || usesCriteriaWeights !== true) {
    throw new TypeError("Invalid experimentalLabCapability declaration.");
  }
  return { ...supported };
}

export const hasNumericWeightsLab = (capability) => capability?.version === 1
  && capability?.contract === TOPSIS_NUMERIC_WEIGHTS.contract
  && Object.keys(capability).length === 2;

export const hasVikorWeightsLab = (capability) => capability?.version === 1
  && capability?.contract === VIKOR_NUMERIC_WEIGHTS.contract && Object.keys(capability).length === 2;
export const hasWaspasExperiments = (c) => c?.version === 1 && c?.contract === WASPAS_EXPERIMENTS.contract && Object.keys(c).length === 2;
export const hasSupportedLab = (capability) => hasNumericWeightsLab(capability) || hasVikorWeightsLab(capability) || hasWaspasExperiments(capability);
