import { createBadRequestError } from "../../utils/common/errors.js";
import { isPlainObject } from "../../utils/common/objects.js";

export const DRAFT_ID_PATTERN = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const SOLAR_CRITERION_IDS = new Set([
  "solar-irradiation-mean-pvgis6-era5-horizontal-2014-2024",
  "solar-irradiation-mean-pvgis6-era5-optimal-2014-2024",
  "solar-irradiation-mean-pvgis6-sarah3-horizontal-2014-2024",
  "solar-irradiation-mean-pvgis6-sarah3-optimal-2014-2024",
]);

const wizardFields = new Set([
  "draftVersion", "inputContractVersion", "legacyObjectiveReview", "objectiveDomainMemory", "activeStep", "completed", "selectedModel", "showConsensusModels",
  "isConsensus", "alternatives", "criteria", "addedExperts", "expertWeights",
  "expertWeightsCustomized", "issueName", "issueDescription", "expressionDomainConfig",
  "paramValues", "criteriaWeightingConfig", "closureDate", "consensusMaxPhases",
  "consensusThreshold", "simulateConsensus", "enableExperimentalLab",
]);
const submissionFields = new Set([
  "selectedModelId", "inputContractVersion", "isConsensus", "alternatives", "criteria", "addedExperts", "issueName",
  "issueDescription", "expressionDomainConfig", "paramValues", "criteriaWeightingConfig",
  "criteriaWeightingParameters", "closureDate", "consensusMaxPhases", "consensusThreshold",
  "simulateConsensus", "enableExperimentalLab",
]);
const privateKey = /^(?:\$|__proto__$|constructor$|prototype$|password$|authorization$|cookie$|jwt$|secret$|api[_-]?key$|(?:access|refresh)[_-]?token$)/i;

function invalid(message) {
  return createBadRequestError(message, { code: "DRAFT_INPUT_INVALID" });
}

function validateContent(value, depth = 0) {
  if (depth > 18) throw invalid("The draft is nested too deeply.");
  if (value === null || typeof value === "boolean" || Number.isFinite(value)) return;
  if (typeof value === "string" && value.length <= 25_000) return;
  if (Array.isArray(value) && value.length <= 500) {
    value.forEach((entry) => validateContent(entry, depth + 1));
    return;
  }
  if (isPlainObject(value) && Object.keys(value).length <= 500) {
    for (const [key, entry] of Object.entries(value)) {
      if (key.length > 254 || key.includes("\0") || privateKey.test(key)) throw invalid("The draft contains a reserved field.");
      validateContent(entry, depth + 1);
    }
    return;
  }
  throw invalid("The draft contains an unsupported or oversized value.");
}

function validateFields(value, allowedFields, label) {
  if (!isPlainObject(value) || Object.keys(value).some((key) => !allowedFields.has(key))) {
    throw invalid(`The ${label} contains unsupported fields.`);
  }
  validateContent(value);
  if (Object.hasOwn(value, "enableExperimentalLab") && typeof value.enableExperimentalLab !== "boolean") {
    throw invalid("Invalid Experimental Lab selection.");
  }
}

function validateGis(data) {
  validateFields(data, new Set(["step", "alternatives", "criteria"]), "GIS selection");
  const { step, alternatives, criteria } = data;
  if (step !== undefined && (!Number.isInteger(step) || step < 0 || step > 2)) throw invalid("Invalid GIS selection step.");
  if (criteria !== undefined && (!Array.isArray(criteria) || criteria.length > 100
    || criteria.some((key) => typeof key !== "string" || !/^[a-z0-9_.:-]{1,128}$/i.test(key))
    || criteria.some((key) => key.toLowerCase().startsWith("solar-") && !SOLAR_CRITERION_IDS.has(key))
    || new Set(criteria).size !== criteria.length)) throw invalid("Invalid GIS criteria selection.");
  if (alternatives === undefined) return;
  if (!Array.isArray(alternatives) || alternatives.length > 200) throw invalid("Invalid GIS alternatives selection.");
  const identities = new Set();
  for (const item of alternatives) {
    validateFields(item, new Set(["projectId", "geometryId", "version", "name", "type", "publicationId"]), "GIS alternative");
    if (!DRAFT_ID_PATTERN.test(item.projectId) || !DRAFT_ID_PATTERN.test(item.geometryId)
      || (item.publicationId != null && !DRAFT_ID_PATTERN.test(item.publicationId))
      || typeof item.version !== "string" || !/^[A-Za-z0-9_-]{64}$/.test(item.version)
      || typeof item.name !== "string" || !item.name.trim() || item.name.length > 120
      || !["Point", "LineString", "Polygon", "MultiPolygon"].includes(item.type)) {
      throw invalid("Invalid GIS alternative reference.");
    }
    const identity = `${item.projectId.toLowerCase()}:${item.geometryId.toLowerCase()}`;
    if (identities.has(identity)) throw invalid("Duplicate GIS alternative.");
    identities.add(identity);
  }
}

export function requireDraftVersion(value) {
  if (!Number.isSafeInteger(value) || value < 1) throw invalid("A valid draft version is required.");
  return value;
}

export function parseDraftPatch(body) {
  validateFields(body, new Set(["version", "operationId", "wizard", "gis", "submission"]), "draft update");
  const version = requireDraftVersion(body.version);
  if (typeof body.operationId !== "string" || !DRAFT_ID_PATTERN.test(body.operationId)) {
    throw invalid("A valid save operation is required.");
  }
  const fields = { submission: null, lastOperation: body.operationId };
  if (Object.hasOwn(body, "wizard")) {
    validateFields(body.wizard, wizardFields, "wizard");
    if (body.wizard.inputContractVersion != null && body.wizard.inputContractVersion !== 2) throw invalid("Invalid decision input version.");
    for (const key of ["alternatives", "criteria", "addedExperts"]) {
      if (Object.hasOwn(body.wizard, key) && !Array.isArray(body.wizard[key])) throw invalid(`Invalid ${key}.`);
    }
    if (body.wizard.activeStep !== undefined && (!Number.isInteger(body.wizard.activeStep)
      || body.wizard.activeStep < 0 || body.wizard.activeStep > 5)) throw invalid("Invalid wizard step.");
    fields.wizard = body.wizard;
  }
  if (Object.hasOwn(body, "gis")) {
    validateGis(body.gis);
    fields.gis = body.gis;
  }
  if (Object.hasOwn(body, "submission")) {
    validateFields(body.submission, submissionFields, "final submission");
    fields.submission = body.submission;
  }
  if (Object.keys(body).length === 2) throw invalid("There are no draft changes to save.");
  return { version, fields };
}
