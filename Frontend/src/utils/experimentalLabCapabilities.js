const contracts = new Set(["topsisNumericWeightsV1", "vikorNumericWeightsV1", "waspasNumericExperimentsV1", "edasNumericWeightsV1", "arasNumericWeightsV1", "marcosNumericWeightsV1"]);
export const supportsLabCapability = capability => capability?.version === 1
  && Object.keys(capability).length === 2 && contracts.has(capability.contract);
export const declaredLabContract = capability => supportsLabCapability(capability)
  && ["waspasNumericExperimentsV1", "vikorNumericWeightsV1", "edasNumericWeightsV1", "arasNumericWeightsV1", "marcosNumericWeightsV1"].includes(capability.contract) ? capability.contract : null;
export const hasDeclaredWaspasExperiments = capability => supportsLabCapability(capability)
  && capability.contract === "waspasNumericExperimentsV1";

export const hasDeclaredEdasWeights = model => model?.apiModelKey === "edas"
  && supportsLabCapability(model.experimentalLabCapability)
  && model.experimentalLabCapability.contract === "edasNumericWeightsV1";

const privateWeightContracts = Object.freeze({
  edas: "edasNumericWeightsV1", aras: "arasNumericWeightsV1", marcos: "marcosNumericWeightsV1",
});
export const hasDeclaredPrivateWeights = model => Object.hasOwn(privateWeightContracts, model?.apiModelKey)
  && supportsLabCapability(model?.experimentalLabCapability)
  && model.experimentalLabCapability.contract === privateWeightContracts[model.apiModelKey];
