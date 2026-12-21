import { createNumericWeightSensitivity } from "../shared/numericWeightSensitivity.js";
import { isValidWaspasRankingEvidence } from "../modelExecution/validateWaspasRankingEvidence.js";
const sensitivity = createNumericWeightSensitivity({ model: "waspas", validateEvidence: isValidWaspasRankingEvidence });
export const makeWaspasSensitivityBase = sensitivity.makeBase;
export const readWaspasWeightSensitivity = sensitivity.read;
