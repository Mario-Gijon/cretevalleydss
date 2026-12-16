export const OBJECTIVE_CAPABILITY_FIELDS = Object.freeze([
  "version", "inputContractVersions", "representations", "evaluationStructureKeys",
  "supportsMixed", "numericConstraints", "missingDataPolicy", "constantPolicy",
  "tiePolicy", "executionEnabled",
]);

const record = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const uniqueStrings = (value) => Array.isArray(value) && value.length > 0
  && value.every((item) => typeof item === "string" && item.trim() === item && item.length > 0)
  && new Set(value).size === value.length;

export function normalizeObjectiveValueCapabilities(value, { modelKind, evaluationStructureKey } = {}) {
  if (value === undefined || value === null) return null;
  const valid = record(value)
    && Object.keys(value).length === OBJECTIVE_CAPABILITY_FIELDS.length
    && OBJECTIVE_CAPABILITY_FIELDS.every((key) => Object.hasOwn(value, key))
    && value.version === 1
    && Array.isArray(value.inputContractVersions) && value.inputContractVersions.length === 1
    && value.inputContractVersions[0] === 2
    && Array.isArray(value.representations) && value.representations.length === 1
    && value.representations[0] === "physicalNumeric"
    && uniqueStrings(value.evaluationStructureKeys)
    && modelKind === "issue" && value.evaluationStructureKeys.includes(evaluationStructureKey)
    && typeof value.supportsMixed === "boolean" && typeof value.executionEnabled === "boolean"
    && record(value.numericConstraints) && Object.keys(value.numericConstraints).length === 2
    && value.numericConstraints.finite === true
    && ["any", "nonNegative", "positive", "modelValidation"].includes(value.numericConstraints.sign)
    && value.missingDataPolicy === "reject"
    && ["modelValidation", "reject"].includes(value.constantPolicy)
    && ["modelValidation", "reject"].includes(value.tiePolicy);
  if (!valid) throw new TypeError("Invalid objectiveValueCapabilities declaration.");
  return {
    version: 1,
    inputContractVersions: [...value.inputContractVersions],
    representations: [...value.representations],
    evaluationStructureKeys: [...value.evaluationStructureKeys],
    supportsMixed: value.supportsMixed,
    numericConstraints: { finite: true, sign: value.numericConstraints.sign },
    missingDataPolicy: value.missingDataPolicy,
    constantPolicy: value.constantPolicy,
    tiePolicy: value.tiePolicy,
    executionEnabled: value.executionEnabled,
  };
}
