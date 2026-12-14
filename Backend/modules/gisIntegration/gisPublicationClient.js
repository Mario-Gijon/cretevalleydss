import { validateSolarPublicationSet } from "./solarPublicationContract.js";

export const GIS_PUBLICATION_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_PUBLICATION_RESPONSE_BYTES = 6 * 1024 * 1024;

const publicationError = (code, message) => Object.assign(new Error(message), { code });
const SOLAR_CRITERION_IDS = new Set([
  "solar-irradiation-mean-pvgis6-era5-horizontal-2014-2024",
  "solar-irradiation-mean-pvgis6-era5-optimal-2014-2024",
  "solar-irradiation-mean-pvgis6-sarah3-horizontal-2014-2024",
  "solar-irradiation-mean-pvgis6-sarah3-optimal-2014-2024",
]);

function upstreamError(response, payload) {
  const detail = payload?.detail;
  const code = typeof detail === "object" && detail !== null && typeof detail.code === "string" ? detail.code : "";
  const known = {
    preparation_changed: [409, "GIS_PREPARATION_CHANGED", "La preparación GIS cambió desde la última revisión. Actualiza el preview y revísalo de nuevo."],
    preparation_fingerprint_conflict: [409, "GIS_PREPARATION_CHANGED", "Esta versión del borrador ya se publicó con otra preparación."],
    publication_set_conflict: [409, "GIS_PUBLICATION_CONFLICT", "La selección ya tiene una publicación incompatible."],
    solar_snapshot_changed: [409, "GIS_PREPARATION_CHANGED", "Cambió un análisis solar guardado. Actualiza el preview y revísalo de nuevo."],
    solar_snapshot_identity_mismatch: [409, "GIS_PREPARATION_CHANGED", "Cambió la identidad de un análisis solar. Actualiza el preview y revísalo de nuevo."],
    geometry_changed: [412, "GIS_GEOMETRY_CHANGED", "Cambió una geometría seleccionada. Recupera el borrador y revisa la selección."],
    solar_criteria_not_publishable: [422, "GIS_SOLAR_NOT_PUBLISHABLE", "La selección solar no tiene cobertura y compatibilidad completas para todas las alternativas."],
  }[code];
  if (known) return Object.assign(publicationError(known[1], known[2]), { status: known[0] });
  const fallback = response.status === 413 ? "La publicación GIS supera el límite permitido. Reduce la selección."
    : response.status === 404 ? "Una geometría o publicación GIS ya no está disponible."
      : "GIS no pudo verificar la selección. El borrador se conserva.";
  return Object.assign(publicationError("GIS_PREPARATION_FAILED", fallback), { status: response.status });
}

export async function previewPreparedGisSelection(draft, actorUserId) {
  const baseUrl = gisServiceUrl();
  const token = process.env.GIS_SERVICE_TOKEN;
  if (!baseUrl || !token || !/^[a-f0-9]{24}$/i.test(String(actorUserId || ""))) {
    throw publicationError("GIS_NOT_CONFIGURED", "GIS server authentication is not configured.");
  }
  const response = await fetch(`${baseUrl}/api/issue-preparation/preview`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-GIS-Service-Token": token,
      "X-GIS-Actor-User": String(actorUserId),
    },
    body: JSON.stringify({
      alternatives: draft.gis.alternatives.map(({ projectId, geometryId, version }) => ({ projectId, geometryId, version })),
      criteria: draft.gis.criteria ?? [],
    }),
    signal: AbortSignal.timeout(30_000),
    redirect: "error",
  });
  const result = await readJsonWithinLimit(response);
  if (!response.ok) throw upstreamError(response, result);
  if (result?.schema_version !== "issue-preparation-preview-1.1.0"
    || result.preparation_format_version !== "issue-preparation-sha256-v2"
    || typeof result.objective_policy_version !== "string"
    || !/^[a-f0-9]{64}$/.test(String(result.preparation_fingerprint || ""))
    || !Array.isArray(result.alternatives) || !Array.isArray(result.criteria)) {
    throw publicationError("PUBLICATION_INVALID", "GIS returned an invalid exact preparation preview.");
  }
  return result;
}

const gisServiceUrl = () => {
  try {
    const url = new URL(process.env.GIS_SERVICE_URL || "");
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) return null;
    return url.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
};

const readJsonWithinLimit = async (response) => {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_PUBLICATION_RESPONSE_BYTES) {
    throw publicationError("PUBLICATION_TOO_LARGE", "GIS publication exceeds the supported response size.");
  }
  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > MAX_PUBLICATION_RESPONSE_BYTES) {
      throw publicationError("PUBLICATION_TOO_LARGE", "GIS publication exceeds the supported response size.");
    }
    return JSON.parse(text);
  }
  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_PUBLICATION_RESPONSE_BYTES) {
      await reader.cancel();
      throw publicationError("PUBLICATION_TOO_LARGE", "GIS publication exceeds the supported response size.");
    }
    chunks.push(Buffer.from(value));
  }
  return JSON.parse(Buffer.concat(chunks, totalBytes).toString("utf8"));
};

export const fetchGisPublication = async (publicationId, actorUserId) => {
  if (!GIS_PUBLICATION_UUID_RE.test(String(publicationId || ""))) {
    throw publicationError("PUBLICATION_INVALID", "GIS publication id is invalid.");
  }
  const baseUrl = gisServiceUrl();
  if (!baseUrl) throw publicationError("GIS_NOT_CONFIGURED", "GIS service is not configured.");
  const serviceToken = process.env.GIS_SERVICE_TOKEN;
  if (!serviceToken || !/^[a-f0-9]{24,128}$/i.test(String(actorUserId || ""))) {
    throw publicationError("GIS_NOT_CONFIGURED", "GIS server authentication is not configured.");
  }
  const response = await fetch(`${baseUrl}/api/objective-comparison-publications/${publicationId}`, {
    headers: {
      Accept: "application/json",
      "X-GIS-Service-Token": serviceToken,
      "X-GIS-Actor-User": String(actorUserId),
    },
    signal: AbortSignal.timeout(10_000),
    redirect: "error",
  });
  if (response.status === 404) throw publicationError("PUBLICATION_NOT_FOUND", "GIS publication does not exist.");
  if (!response.ok) throw publicationError("GIS_UPSTREAM_ERROR", "GIS service returned an error.");
  let publication;
  try {
    publication = await readJsonWithinLimit(response);
  } catch (error) {
    if (error?.code) throw error;
    throw publicationError("PUBLICATION_INVALID", "GIS publication response is not valid JSON.");
  }
  if (publication?.id !== publicationId || !Array.isArray(publication?.criteria)
    || !Array.isArray(publication?.comparison?.alternatives)) {
    throw publicationError("PUBLICATION_INVALID", "GIS publication has an unsupported format.");
  }
  return publication;
};

export const buildGisPublicationPreview = (publication) => {
  const criteria = publication.criteria.map((criterion) => ({
    id: String(criterion.id || ""),
    name: String(criterion.name || ""),
    description: String(criterion.description || ""),
    unit: String(criterion.unit || ""),
    definitionAvailable: criterion.definition_available !== false,
  })).filter((criterion) => criterion.id && criterion.name);
  const alternatives = publication.comparison.alternatives.map((alternative) => ({
    geometryId: String(alternative.geometry_id || ""),
    name: String(alternative.name || ""),
    geometryType: String(alternative.geometry_type || ""),
    geometryRevision: Number.isInteger(alternative.geometry_revision) ? alternative.geometry_revision : null,
    criteria: criteria.map((criterion) => {
      const cell = (Array.isArray(alternative.cells) ? alternative.cells : [])
        .find((item) => item?.criterion_id === criterion.id);
      return {
        criterionId: criterion.id,
        value: typeof cell?.value === "number" && Number.isFinite(cell.value) ? cell.value : null,
        unit: String(cell?.unit || criterion.unit),
        status: String(cell?.status || "insufficient_data"),
      };
    }),
  })).filter((alternative) => GIS_PUBLICATION_UUID_RE.test(alternative.geometryId) && alternative.name);
  if (alternatives.length < 1) throw publicationError("PUBLICATION_INVALID", "GIS publication contains no alternatives.");
  return {
    id: publication.id,
    createdAt: publication.created_at,
    projectId: publication.source?.project_id || publication.comparison?.project_id || null,
    completeness: publication.completeness || null,
    criteria,
    alternatives,
  };
};

export async function publishPreparedGisSelection(draft, actorUserId, preparationFingerprint) {
  const baseUrl = gisServiceUrl();
  const token = process.env.GIS_SERVICE_TOKEN;
  if (!baseUrl || !token || !/^[a-f0-9]{24}$/i.test(String(actorUserId || ""))) {
    throw publicationError("GIS_NOT_CONFIGURED", "GIS server authentication is not configured.");
  }
  const criteriaSelected = (draft.gis.criteria ?? []).length > 0;
  const review = draft.gis.reviewedPreparation;
  if (criteriaSelected && (!review || review.draftVersion !== draft.version
    || review.formatVersion !== "issue-preparation-sha256-v2"
    || !/^[a-f0-9]{64}$/.test(String(review.fingerprint || ""))
    || !/^[a-f0-9]{64}$/.test(String(preparationFingerprint || ""))
    || preparationFingerprint !== review.fingerprint)) {
    throw Object.assign(publicationError("GIS_PREPARATION_REQUIRED", "Revisa los valores exactos de la selección GIS antes de generar."), { status: 409 });
  }
  const requestBody = {
    draftId: draft._id,
    draftVersion: draft.version,
    alternatives: draft.gis.alternatives.map(({ projectId, geometryId, version }) => ({ projectId, geometryId, version })),
    criteria: draft.gis.criteria ?? [],
    ...(criteriaSelected ? { preparationFingerprint } : {}),
  };
  const response = await fetch(`${baseUrl}/api/issue-preparation/publications`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-GIS-Service-Token": token,
      "X-GIS-Actor-User": String(actorUserId),
    },
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(30_000),
    redirect: "error",
  });
  const result = await readJsonWithinLimit(response);
  if (!response.ok) throw upstreamError(response, result);
  if (!Array.isArray(result?.publications)) throw publicationError("PUBLICATION_INVALID", "GIS returned an invalid selection.");
  const full = await Promise.all(result.publications.map(async (summary) => {
    if (!GIS_PUBLICATION_UUID_RE.test(String(summary?.id || ""))) {
      throw publicationError("PUBLICATION_INVALID", "GIS returned an invalid publication reference.");
    }
    return fetchGisPublication(summary.id, actorUserId);
  }));
  const selection = {
    draftId: draft._id,
    draftVersion: draft.version,
    alternatives: draft.gis.alternatives,
    criteria: draft.gis.criteria ?? [],
  };
  const hasSolar = selection.criteria.some((id) => SOLAR_CRITERION_IDS.has(id));
  let solarSummaryByProject = new Map();
  if (hasSolar) {
    const validated = validateSolarPublicationSet({
      publications: full,
      selection,
      ownerUserId: actorUserId,
      preparationFingerprint,
    });
    solarSummaryByProject = new Map(validated.summaries.map((item) => [item.projectId, item]));
  }
  return full.map((publication) => {
    const schema = publication.publication_schema_version;
    const compatibleTraditionalLegacySchema = schema === "objective-comparison-publication-1.1" && !hasSolar;
    if (schema !== "objective-comparison-publication-1.3" && !compatibleTraditionalLegacySchema) {
      throw publicationError("PUBLICATION_INVALID", "GIS returned an unsupported publication version.");
    }
    const solarSummary = solarSummaryByProject.get(publication.source?.project_id);
    return {
      id: publication.id,
      projectId: publication.source?.project_id,
      projectName: publication.source?.project_name,
      publicationSchemaVersion: schema,
      ...(solarSummary ? {
        preparationIdentity: solarSummary.preparationIdentity,
        solarCompatibility: solarSummary.solarCompatibility,
        solarCellSources: solarSummary.solarCellSources,
      } : {}),
      criteria: publication.criteria,
      alternatives: publication.comparison.alternatives.map((alternative) => ({
        geometryId: alternative.geometry_id,
        name: alternative.name,
        geometryType: alternative.geometry_type,
        geometryRevision: alternative.geometry_revision,
        geometryFingerprint: alternative.geometry_fingerprint,
      })),
    };
  });
}
