import { loadPrivateWeights, resolvePrivateWeights, privateWeightsExecutionInput,
  normalizePrivateWeightsResult, privateConfirmationOutcome, previewPrivateWeights } from "./privateWeightsService.js";

export const loadEdasWeights = args => loadPrivateWeights("edas", args);
export const resolveEdasWeights = (base, input) => resolvePrivateWeights("edas", base, input);
export const edasExecutionInput = privateWeightsExecutionInput;
export const normalizeEdasWeightsResult = (result, base, vector) => normalizePrivateWeightsResult("edas", result, base, vector);
export const edasConfirmationOutcome = result => privateConfirmationOutcome("edas", result);
export const previewEdasWeights = args => previewPrivateWeights("edas", args);
