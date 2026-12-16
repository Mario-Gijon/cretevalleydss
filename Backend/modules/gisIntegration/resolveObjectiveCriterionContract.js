import { normalizeObjectiveValueCapabilities } from "../decisionPlugins/objectiveValueCapabilities.js";
import { createBadRequestError } from "../../utils/common/errors.js";

const issue = (code, alternativeId = null, details = null) => ({ code, alternativeId, ...(details ? { details } : {}) });
const finite = (value) => typeof value === "number" && Number.isFinite(value);
const nonempty = (value) => typeof value === "string" && value.trim().length > 0;
const hash = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

export function modelCompatibility({ model, structure, mixed }) {
  let capability;
  try {
    capability = normalizeObjectiveValueCapabilities(model?.objectiveValueCapabilities, {
      modelKind: model?.modelKind, evaluationStructureKey: model?.evaluationStructureKey,
    });
  } catch {
    return { compatible: false, executionReady: false, reasons: ["INVALID_MODEL_CAPABILITIES"] };
  }
  if (!capability) return { compatible: false, executionReady: false, reasons: ["OBJECTIVE_MODEL_UNSUPPORTED"] };
  const reasons = [];
  if (structure?.key !== model.evaluationStructureKey
    || !structure?.objectiveConfigurationContractVersions?.includes(2)
    || !capability.evaluationStructureKeys.includes(structure?.key)) reasons.push("OBJECTIVE_STRUCTURE_UNSUPPORTED");
  if (mixed && !capability.supportsMixed) reasons.push("MIXED_MODES_UNSUPPORTED");
  const compatible = reasons.length === 0;
  // A declaration alone can never enable execution. The structure must implement it too.
  const executionReady = compatible && capability.executionEnabled === true
    && structure?.objectiveExecutionContractVersions?.includes(2) === true
    && typeof structure?.prepareObjectiveExecution === "function";
  return { compatible, executionReady, reasons, capability };
}

// Only call with sources returned by resolveGisIssueSourcesOrThrow, never with request values.
export function resolveObjectiveCriterionContract({ criterion, source, alternatives, model, structure, mixed }) {
  const compatibility = modelCompatibility({ model, structure, mixed });
  const blockers = compatibility.reasons.map((code) => issue(code));
  const warnings = [];
  const unit = nonempty(source?.unit) ? source.unit : null;
  if (!source || source.definitionAvailable === false) blockers.push(issue("OBJECTIVE_SOURCE_UNAVAILABLE"));
  if (!nonempty(source?.definitionVersion) || !nonempty(source?.catalogVersion)) {
    blockers.push(issue("OBJECTIVE_DEFINITION_VERSION_MISSING"));
  }
  if (!unit) blockers.push(issue("OBJECTIVE_UNIT_MISSING"));
  const sourceValues = Array.isArray(source?.values) ? source.values : [];
  const valuesById = new Map();
  const alternativeIds = new Set(alternatives.map((item) => item.draftId));
  for (const cell of sourceValues) {
    if (!cell?.draftId || !alternativeIds.has(cell.draftId) || valuesById.has(cell.draftId)) {
      blockers.push(issue("OBJECTIVE_SOURCE_AMBIGUOUS", cell?.draftId ?? null));
    } else valuesById.set(cell.draftId, cell);
  }
  const measurements = alternatives.map((alternative) => {
    const id = alternative.draftId;
    const cell = valuesById.get(id);
    const problems = [];
    if (!alternative.gisSource || !cell || cell.status === "missing_source") {
      problems.push(issue("OBJECTIVE_MEASUREMENT_MISSING", id));
    } else {
      if (!cell.publicationId || !cell.geometryId || cell.geometryId !== alternative.gisSource.geometryId) {
        problems.push(issue("OBJECTIVE_SOURCE_UNVERIFIED", id));
      }
      if (cell.publicationSourceKind !== "issue_preparation"
        || !["objective-comparison-publication-1.2", "objective-comparison-publication-1.3"].includes(cell.publicationSchemaVersion)
        || !hash(cell.preparationFingerprint) || !Number.isSafeInteger(cell.geometryRevision)
        || cell.geometryRevision < 1 || !hash(cell.geometryFingerprint)) {
        problems.push(issue("OBJECTIVE_PUBLICATION_UNVERIFIED", id));
      }
      if (!unit || !nonempty(cell.unit) || cell.unit !== unit) problems.push(issue("OBJECTIVE_UNIT_MISMATCH", id));
      if (cell.status !== "available" || (cell.dataStatus && cell.dataStatus !== "available")
        || cell.evaluationEligible !== true) {
        problems.push(issue("OBJECTIVE_NOT_ELIGIBLE", id, { reason: cell.evaluationReason || cell.status }));
      }
      if (!nonempty(cell.eligibilityPolicyId) || !nonempty(cell.eligibilityPolicyVersion)) {
        problems.push(issue("OBJECTIVE_POLICY_UNVERIFIED", id));
      }
      if (!finite(cell.referenceValue) || !finite(cell.evaluationValue)) {
        problems.push(issue("OBJECTIVE_VALUE_NOT_FINITE", id));
      }
      const solar = cell.provenance?.kind === "solar_analysis_snapshot";
      if (solar ? !hash(cell.provenance.compatibilitySha256)
        : !nonempty(cell.eligibilityPolicyId) || !nonempty(cell.eligibilityPolicyVersion)
          || cell.comparability?.state !== "comparable") {
        problems.push(issue("OBJECTIVE_COMPARABILITY_UNVERIFIED", id));
      }
      const sign = compatibility.capability?.numericConstraints?.sign;
      if (finite(cell.evaluationValue) && ((sign === "positive" && cell.evaluationValue <= 0)
        || (sign === "nonNegative" && cell.evaluationValue < 0))) {
        problems.push(issue("OBJECTIVE_NUMERIC_CONSTRAINT", id));
      }
      for (const warning of Array.isArray(cell.provenance?.warnings) ? cell.provenance.warnings : []) {
        warnings.push(issue("GIS_QUALITY_WARNING", id, { warning }));
      }
    }
    blockers.push(...problems);
    return {
      alternativeId: id,
      referenceValue: finite(cell?.referenceValue) ? cell.referenceValue : null,
      evaluationValue: problems.length === 0 && finite(cell?.evaluationValue) ? cell.evaluationValue : null,
      eligible: problems.length === 0 && !!cell,
      status: cell?.status ?? "missing_source",
      publicationId: cell?.publicationId ?? null,
      publicationSchemaVersion: cell?.publicationSchemaVersion ?? null,
      preparationFingerprint: cell?.preparationFingerprint ?? null,
      geometryId: cell?.geometryId ?? null,
      geometryRevision: cell?.geometryRevision ?? null,
      geometryFingerprint: cell?.geometryFingerprint ?? null,
      eligibilityPolicyId: cell?.eligibilityPolicyId ?? null,
      eligibilityPolicyVersion: cell?.eligibilityPolicyVersion ?? null,
      provenance: cell?.provenance ?? null,
      comparability: cell?.comparability ?? null,
      dataStatus: cell?.dataStatus ?? null,
      reason: cell?.evaluationReason ?? null,
    };
  });
  const eligible = measurements.filter((cell) => cell.eligible);
  const signatures = new Set(eligible.map((cell) => cell.provenance?.kind === "solar_analysis_snapshot"
    ? "solar:" + cell.provenance.compatibilitySha256 : "publication:" + cell.publicationId));
  if (signatures.size > 1) blockers.push(issue("OBJECTIVE_SOURCES_INCOMPARABLE"));
  if (eligible.length && eligible.length === alternatives.length && signatures.size === 1) {
    const values = eligible.map((cell) => cell.evaluationValue);
    if (new Set(values).size < values.length) {
      warnings.push(issue("OBJECTIVE_TIED_VALUES"));
      if (compatibility.capability?.tiePolicy === "reject") blockers.push(issue("OBJECTIVE_TIES_REJECTED"));
    }
    if (values.every((value) => value === values[0])) {
      warnings.push(issue(values[0] === 0 ? "OBJECTIVE_ZERO_COLUMN" : "OBJECTIVE_CONSTANT_COLUMN"));
      if (compatibility.capability?.constantPolicy === "reject") blockers.push(issue("OBJECTIVE_CONSTANT_REJECTED"));
    }
  }
  const configurationCompatible = blockers.length === 0 && alternatives.length > 0;
  const executionBlockers = compatibility.executionReady ? [] : [issue("OBJECTIVE_EXECUTION_NOT_ENABLED")];
  const problems = [...blockers, ...executionBlockers];
  return {
    criterionId: criterion.id, name: criterion.name, requestedMode: "objective",
    admittedMode: configurationCompatible ? "objective" : null,
    modelCompatible: compatibility.compatible, executionReady: compatibility.executionReady,
    creationAllowed: configurationCompatible && compatibility.executionReady,
    unit, totalAlternatives: alternatives.length,
    definitionVersion: source?.definitionVersion ?? null, catalogVersion: source?.catalogVersion ?? null,
    method: source?.method ?? null,
    availableMeasurements: measurements.filter((cell) => cell.status === "available" && cell.referenceValue !== null).length,
    eligibleMeasurements: eligible.length,
    missingAlternatives: measurements.filter((cell) => cell.status === "missing_source").map((cell) => cell.alternativeId),
    measurements, blockingIssues: problems, warnings,
    qualityIssues: problems.filter((item) => ["OBJECTIVE_NOT_ELIGIBLE", "OBJECTIVE_POLICY_UNVERIFIED"].includes(item.code)),
    comparabilityIssues: problems.filter((item) => ["OBJECTIVE_SOURCES_INCOMPARABLE", "OBJECTIVE_COMPARABILITY_UNVERIFIED", "OBJECTIVE_UNIT_MISMATCH"].includes(item.code)),
  };
}

export function buildObjectiveCompatibilityPreview({ criteria, alternatives, resolved, model, structure }) {
  const leaves = (nodes) => (nodes ?? []).flatMap((node) =>
    node.children?.length ? leaves(node.children) : [node]);
  const selected = leaves(criteria);
  const mode = (node) => node.evaluationMode ?? node.gisEvaluationMode ?? (node.gisSource ? "objective" : "expert");
  const mixed = selected.some((node) => mode(node) === "expert");
  return selected.map((criterion) => {
    const source = resolved?.criteria.find((item) => item.draftId === criterion.id);
    const option = criterion.gisSource ? {
      ...modelCompatibility({ model, structure, mixed: selected.some((node) => node.id !== criterion.id && mode(node) === "expert") }),
      bulkModelCompatible: modelCompatibility({ model, structure, mixed: selected.some((node) => !node.gisSource) }).compatible,
    } : null;
    const objectiveOption = option ? {
      modelCompatible: option.compatible, executionReady: option.executionReady,
      blockingIssues: option.reasons.map((code) => issue(code)), bulkModelCompatible: option.bulkModelCompatible,
    } : null;
    if (!["objective", "expert"].includes(mode(criterion))) {
      return {
        criterionId: criterion.id, name: criterion.name, requestedMode: mode(criterion), admittedMode: null,
        modelCompatible: false, unit: source?.unit ?? null, totalAlternatives: alternatives.length,
        availableMeasurements: 0, eligibleMeasurements: 0, missingAlternatives: [],
        blockingIssues: [issue("DECISION_INPUT_MODE_INVALID")], qualityIssues: [], comparabilityIssues: [],
        warnings: [], creationAllowed: false,
      };
    }
    if (mode(criterion) === "expert") {
      const modelCompatible = Boolean(model && typeof structure?.key === "string" && structure.key === model.evaluationStructureKey);
      const references = Array.isArray(source?.values) ? source.values : [];
      return {
        criterionId: criterion.id, name: criterion.name, requestedMode: "expert", admittedMode: modelCompatible ? "expert" : null,
        modelCompatible, objectiveOption, evaluationStructureKey: structure?.key ?? null,
        unit: source?.unit ?? null, totalAlternatives: alternatives.length,
        availableMeasurements: references.filter((cell) => cell.status === "available" && finite(cell.referenceValue)).length,
        eligibleMeasurements: references.filter((cell) => cell.evaluationEligible === true && finite(cell.evaluationValue)).length,
        measurements: references.map((cell) => ({
          alternativeId: cell.draftId, referenceValue: finite(cell.referenceValue) ? cell.referenceValue : finite(cell.value) ? cell.value : null,
          status: cell.status, unit: cell.unit ?? source?.unit ?? null, publicationId: cell.publicationId ?? null,
          geometryId: cell.geometryId ?? null,
        })),
        missingAlternatives: source ? alternatives.filter((alternative) => !references.some((cell) => cell.draftId === alternative.draftId && cell.status !== "missing_source")).map((alternative) => alternative.draftId) : [],
        blockingIssues: modelCompatible ? [] : [issue("EXPERT_MODEL_UNAVAILABLE")],
        qualityIssues: [], comparabilityIssues: [], warnings: [], creationAllowed: null,
      };
    }
    return { ...resolveObjectiveCriterionContract({ criterion, source, alternatives, model, structure, mixed }), objectiveOption };
  });
}

export function summarizeObjectiveMatrix(reports) {
  const objectives = reports.filter((report) => report.requestedMode === "objective");
  if (!objectives.length || objectives.length !== reports.length
    || objectives.some((report) => report.admittedMode !== "objective")) return [];
  const constant = (report) => report.measurements?.length > 0
    && report.measurements.every((cell) => cell.evaluationValue === report.measurements[0].evaluationValue);
  return objectives.every(constant) ? [issue("OBJECTIVE_MATRIX_NO_DISCRIMINATION")] : [];
}

export function assertObjectiveCriteriaReadyOrThrow(reports) {
  const blocked = reports.filter((report) => report.requestedMode === "objective" && !report.creationAllowed);
  if (blocked.length) {
    throw createBadRequestError("Objective criteria require complete, verified measurements and an enabled execution contract.", {
      code: "OBJECTIVE_CRITERIA_BLOCKED", field: "criteria",
      details: { criteria: blocked.map(({ criterionId, name, blockingIssues }) => ({ criterionId, name, blockingIssues })) },
    });
  }
}
