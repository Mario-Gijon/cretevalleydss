import { createNumericWeightSensitivity } from "../shared/numericWeightSensitivity.js";
import { isValidEdasRankingEvidence } from "../modelExecution/validateEdasRankingEvidence.js";
const sensitivity = createNumericWeightSensitivity({ model: "edas", validateEvidence: isValidEdasRankingEvidence });
export const makeEdasSensitivityBase = sensitivity.makeBase;
export const readEdasWeightSensitivity = sensitivity.read;
