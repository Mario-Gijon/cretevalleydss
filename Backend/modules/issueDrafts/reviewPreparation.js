import { createHash } from "node:crypto";
import { IssueDraft } from "../../models/IssueDrafts.js";
import { AppError, createBadRequestError } from "../../utils/common/errors.js";
import { previewPreparedGisSelection } from "../gisIntegration/gisPublicationClient.js";
import { draftConflict, draftFilter, getDraft } from "./store.js";

const FINGERPRINT_RE = /^[a-f0-9]{64}$/;
const SOLAR_CRITERIA = new Set([
  "solar-irradiation-mean-pvgis6-era5-horizontal-2014-2024",
  "solar-irradiation-mean-pvgis6-era5-optimal-2014-2024",
  "solar-irradiation-mean-pvgis6-sarah3-horizontal-2014-2024",
  "solar-irradiation-mean-pvgis6-sarah3-optimal-2014-2024",
]);

function exactSelection(draft, preview) {
  const expectedAlternatives = (draft.gis.alternatives ?? []).map(({ projectId, geometryId }) => `${projectId}:${geometryId}`);
  const actualAlternatives = preview.alternatives.map(({ projectId, geometryId }) => `${projectId}:${geometryId}`);
  return expectedAlternatives.length > 0
    && JSON.stringify(expectedAlternatives) === JSON.stringify(actualAlternatives)
    && JSON.stringify(draft.gis.criteria ?? []) === JSON.stringify(preview.criteria);
}

function validateExactPreview(draft, preview) {
  if (preview?.schema_version !== "issue-preparation-preview-1.1.0"
    || preview.preparation_format_version !== "issue-preparation-sha256-v2"
    || !FINGERPRINT_RE.test(String(preview.preparation_fingerprint || ""))
    || typeof preview.objective_policy_version !== "string"
    || !Array.isArray(preview.alternatives) || !Array.isArray(preview.criteria)
    || !exactSelection(draft, preview)) {
    throw new AppError("GIS returned a preview that does not match the saved draft selection.", {
      statusCode: 502, code: "GIS_PREVIEW_MISMATCH",
    });
  }
  const solarIds = (draft.gis.criteria ?? []).filter((id) => SOLAR_CRITERIA.has(id));
  const objectiveIds = (draft.gis.criteria ?? []).filter((id) => !SOLAR_CRITERIA.has(id));
  const objectiveCells = preview.alternatives.flatMap((alternative) => (alternative.cells ?? [])
    .filter((cell) => objectiveIds.includes(cell.criterion_id)));
  if (objectiveCells.length !== objectiveIds.length * draft.gis.alternatives.length
    || objectiveCells.some((cell) => typeof cell.evaluation_eligible !== "boolean"
      || !(cell.reference_value === null || (typeof cell.reference_value === "number" && Number.isFinite(cell.reference_value)))
      || !(cell.evaluation_value === null || (typeof cell.evaluation_value === "number" && Number.isFinite(cell.evaluation_value)))
      || (cell.evaluation_eligible ? cell.evaluation_value !== cell.reference_value : cell.evaluation_value !== null))) {
    throw new AppError("GIS returned inconsistent objective eligibility for the reviewed selection.", {
      statusCode: 502, code: "GIS_PREVIEW_INVALID",
    });
  }
  const objectiveEligibility = preview.objective_publication_eligibility;
  if (!objectiveEligibility || typeof objectiveEligibility.eligible !== "boolean"
    || (objectiveIds.length > 0 && objectiveEligibility.eligible !== objectiveCells.every((cell) => cell.evaluation_eligible === true))) {
    throw new AppError("GIS returned inconsistent objective publication eligibility.", {
      statusCode: 502, code: "GIS_PREVIEW_INVALID",
    });
  }
  if (solarIds.length) {
    const eligibility = preview.solar_publication_eligibility;
    const compatibility = preview.compatibility;
    const solarCells = preview.alternatives.flatMap((alternative) => (alternative.cells ?? [])
      .filter((cell) => solarIds.includes(cell.criterion_id)));
    if (eligibility?.state === "eligible" && eligibility.eligible === true) {
      if (solarIds.some((id) => compatibility?.[id]?.state !== "compatible"
        || compatibility?.[id]?.evaluation_eligible !== true)) {
        throw new AppError("GIS returned inconsistent solar eligibility for the reviewed selection.", {
          statusCode: 502, code: "GIS_PREVIEW_INVALID",
        });
      }
      if (solarCells.length !== solarIds.length * draft.gis.alternatives.length
        || solarCells.some((cell) => cell?.status !== "available" || cell.evaluation_eligible !== true
          || typeof cell.evaluation_value !== "number" || !Number.isFinite(cell.evaluation_value)
          || cell.evaluation_value < 0 || cell.value !== cell.evaluation_value)) {
        throw new AppError("GIS returned incomplete solar cells for an eligible preview.", {
          statusCode: 502, code: "GIS_PREVIEW_INVALID",
        });
      }
    } else if (eligibility?.state !== "blocked" || eligibility.eligible !== false) {
      throw new AppError("GIS returned an invalid solar publication eligibility state.", {
        statusCode: 502, code: "GIS_PREVIEW_INVALID",
      });
    }
  }
}

export async function reviewIssueDraftPreparation({ id, owner, version, sessionId }) {
  let draft = await getDraft(id, owner);
  if (draft.state !== "active" || draft.version !== version) throw draftConflict();
  if (draft.gis?.step !== 2 || !draft.gis?.alternatives?.length) {
    throw createBadRequestError("Select and review GIS alternatives before preparing the publication.");
  }
  let preview;
  try {
    preview = await previewPreparedGisSelection(draft, owner);
  } catch (error) {
    if (error?.status) throw new AppError(error.message, { statusCode: error.status, code: error.code || "GIS_PREPARATION_FAILED" });
    throw new AppError("The GIS service could not review the exact selection. The draft was not changed.", {
      statusCode: 502, code: error?.code || "GIS_UNAVAILABLE",
    });
  }
  validateExactPreview(draft, preview);
  const review = {
    state: "reviewed",
    formatVersion: preview.preparation_format_version,
    fingerprint: preview.preparation_fingerprint,
    draftVersion: version,
    alternatives: draft.gis.alternatives.map(({ projectId, geometryId, version: geometryVersion }) => ({ projectId, geometryId, version: geometryVersion })),
    criteria: [...(draft.gis.criteria ?? [])],
    solarEligibility: preview.solar_publication_eligibility,
    objectiveEligibility: preview.objective_publication_eligibility,
    reviewedAt: new Date(),
    sessionBindingHash: createHash("sha256").update(String(sessionId || "")).digest("hex"),
  };
  const updated = await IssueDraft.findOneAndUpdate(
    { ...draftFilter(id, owner), state: "active", version },
    { $set: { "gis.reviewedPreparation": review } },
    { returnDocument: "after", runValidators: true },
  ).lean();
  if (!updated) {
    draft = await getDraft(id, owner);
    if (draft.state === "active" && draft.version === version
      && draft.gis?.reviewedPreparation?.fingerprint === review.fingerprint
      && draft.gis.reviewedPreparation.sessionBindingHash === review.sessionBindingHash) {
      return { draft, preview };
    }
    throw draftConflict();
  }
  return { draft: updated, preview };
}

export function isCurrentPreparationReview(draft, sessionId) {
  const review = draft?.gis?.reviewedPreparation;
  if (!review || review.state !== "reviewed" || review.draftVersion !== draft.version || review.formatVersion !== "issue-preparation-sha256-v2"
    || !FINGERPRINT_RE.test(String(review.fingerprint || ""))) return false;
  if (JSON.stringify(review.criteria) !== JSON.stringify(draft.gis.criteria ?? [])) return false;
  const alternatives = (draft.gis.alternatives ?? []).map(({ projectId, geometryId, version }) => ({ projectId, geometryId, version }));
  if (JSON.stringify(review.alternatives) !== JSON.stringify(alternatives)) return false;
  return review.sessionBindingHash === createHash("sha256").update(String(sessionId || "")).digest("hex");
}
