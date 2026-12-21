import { createNumericWeightSensitivity } from "../shared/numericWeightSensitivity.js";
import { isValidMarcosRankingEvidence } from "../modelExecution/validateMarcosRankingEvidence.js";
const sensitivity = createNumericWeightSensitivity({ model: "marcos", validateEvidence: isValidMarcosRankingEvidence });
export const makeMarcosSensitivityBase = sensitivity.makeBase;
export const readMarcosWeightSensitivity = sensitivity.read;
