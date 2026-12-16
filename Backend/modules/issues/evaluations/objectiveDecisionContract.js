import { createBadRequestError } from "../../../utils/common/errors.js";
import { toIdString } from "../../../utils/common/ids.js";

export const isObjectiveCriterion = (issue, criterion) =>
  issue?.inputContractVersion === 2 && criterion?.evaluationMode === "objective";

// Only the verified snapshot embedded at creation is authoritative after creation.
export const getObjectiveValuesOrThrow = ({ issue, criterionId, alternativeIds }) => {
  const sources = (issue?.gisIntegration?.criteria || []).filter(
    (source) => toIdString(source.criterion) === criterionId
  );
  const invalid = () => {
    throw createBadRequestError("The objective snapshot is incomplete or inconsistent.", {
      code: "OBJECTIVE_SNAPSHOT_INVALID", field: "criteria", details: { criterionId },
    });
  };
  if (sources.length !== 1) return invalid();
  const source = sources[0];
  if (source.evaluationMode !== "objective" || !source.unit || !source.definitionVersion
    || !source.catalogVersion || !Array.isArray(source.values)
    || source.values.length !== alternativeIds.length) return invalid();
  const values = {};
  for (const cell of source.values) {
    const id = toIdString(cell.alternative);
    const geometry = (issue.gisIntegration.alternatives || []).find((item) => toIdString(item.alternative) === id);
    if (!alternativeIds.includes(id) || Object.hasOwn(values, id)
      || cell.status !== "available" || cell.evaluationEligible !== true
      || typeof cell.evaluationValue !== "number" || !Number.isFinite(cell.evaluationValue)
      || cell.unit !== source.unit || !cell.publicationId || !cell.geometryId
      || cell.publicationSchemaVersion !== "objective-comparison-publication-1.3"
      || !/^[a-f0-9]{64}$/.test(cell.preparationFingerprint || "")
      || !Number.isSafeInteger(cell.geometryRevision) || cell.geometryRevision < 1
      || !/^[a-f0-9]{64}$/.test(cell.geometryFingerprint || "")
      || !geometry || geometry.geometryId !== cell.geometryId || geometry.geometryRevision !== cell.geometryRevision
      || geometry.geometryFingerprint !== cell.geometryFingerprint
      || !cell.eligibilityPolicyId || !cell.eligibilityPolicyVersion) return invalid();
    values[id] = cell.evaluationValue;
  }
  return { values, unit: source.unit };
};
