import { makeEdasSensitivityBase } from "../edas/edasSensitivity.js";
import { makeArasSensitivityBase } from "../aras/arasSensitivity.js";
import { makeMarcosSensitivityBase } from "../marcos/marcosSensitivity.js";
import { isValidEdasRankingEvidence } from "../modelExecution/validateEdasRankingEvidence.js";
import { isValidArasWeightEvidence } from "../modelExecution/validateArasWeightEvidence.js";
import { isValidMarcosRankingEvidence } from "../modelExecution/validateMarcosRankingEvidence.js";

// Routes and validators are selected by the server's fixed route handler.
const adapters = Object.freeze({
  edas: Object.freeze({ path: "/edas", makeBase: makeEdasSensitivityBase, validate: isValidEdasRankingEvidence, recordedWeights: false, includeModelId: true, ratioLimit: 512,
    confirmationEvidence: (raw, e) => ({ edasEvidence: [e, raw.edasDistances] }) }),
  aras: Object.freeze({ path: "/aras", makeBase: makeArasSensitivityBase, validate: isValidArasWeightEvidence, recordedWeights: true, ratioLimit: 512, verifyRequestMatrix: true,
    checkNames: true, confirmationEvidence: (raw, e) => ({ modelEvidence: [raw.matrix_used, raw.weights_used, e, raw.arasUtilities] }) }),
  marcos: Object.freeze({ path: "/marcos", makeBase: makeMarcosSensitivityBase,
    validate: isValidMarcosRankingEvidence, recordedWeights: true, ratioLimit: 2048, verifyRequestMatrix: true, checkNames: true,
    equalRedistribution: true, confirmationEvidence: (raw, e) => ({ modelEvidence: [raw.matrix_used, raw.weights_used, e, raw.marcosUtilities] }) }),
});

export function privateWeightAdapter(model) {
  if (!Object.hasOwn(adapters, model)) throw new TypeError("Unsupported private weight model");
  return adapters[model];
}

export function hasPrivateWeightAdapter(model) {
  return Object.hasOwn(adapters, model);
}
