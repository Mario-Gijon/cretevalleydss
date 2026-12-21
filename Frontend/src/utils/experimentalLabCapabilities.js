const contracts = new Set(["topsisNumericWeightsV1", "vikorNumericWeightsV1", "waspasNumericExperimentsV1"]);
export const supportsLabCapability = capability => capability?.version === 1
  && Object.keys(capability).length === 2 && contracts.has(capability.contract);
export const declaredLabContract = capability => supportsLabCapability(capability)
  && ["waspasNumericExperimentsV1", "vikorNumericWeightsV1"].includes(capability.contract) ? capability.contract : null;
export const hasDeclaredWaspasExperiments = capability => supportsLabCapability(capability)
  && capability.contract === "waspasNumericExperimentsV1";
