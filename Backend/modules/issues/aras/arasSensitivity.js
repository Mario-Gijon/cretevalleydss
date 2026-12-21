import { createNumericWeightSensitivity } from "../shared/numericWeightSensitivity.js";
import { isValidArasRankingEvidence } from "../modelExecution/validateArasRankingEvidence.js";
const sensitivity = createNumericWeightSensitivity({ model: "aras", validateEvidence: isValidArasRankingEvidence });
export const makeArasSensitivityBase = sensitivity.makeBase;
export const readArasWeightSensitivity = sensitivity.read;
