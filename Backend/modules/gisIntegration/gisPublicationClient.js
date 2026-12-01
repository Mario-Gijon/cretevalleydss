export const GIS_PUBLICATION_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_PUBLICATION_RESPONSE_BYTES = 6 * 1024 * 1024;

const publicationError = (code, message) => Object.assign(new Error(message), { code });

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

export async function publishPreparedGisSelection(draft, actorUserId) {
  const baseUrl = gisServiceUrl();
  const token = process.env.GIS_SERVICE_TOKEN;
  if (!baseUrl || !token || !/^[a-f0-9]{24}$/i.test(String(actorUserId || ""))) {
    throw publicationError("GIS_NOT_CONFIGURED", "GIS server authentication is not configured.");
  }
  const response = await fetch(`${baseUrl}/api/issue-preparation/publications`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-GIS-Service-Token": token,
      "X-GIS-Actor-User": String(actorUserId),
    },
    body: JSON.stringify({
      draftId: draft._id,
      draftVersion: draft.version,
      alternatives: draft.gis.alternatives.map(({ projectId, geometryId, version }) => ({ projectId, geometryId, version })),
      criteria: draft.gis.criteria ?? [],
    }),
    signal: AbortSignal.timeout(30_000),
    redirect: "error",
  });
  const result = await readJsonWithinLimit(response);
  if (!response.ok) {
    const message = typeof result?.detail === "string" ? result.detail : "GIS could not verify the selection.";
    throw Object.assign(publicationError("GIS_PREPARATION_FAILED", message), { status: response.status });
  }
  if (!Array.isArray(result?.publications)) throw publicationError("PUBLICATION_INVALID", "GIS returned an invalid selection.");
  return result.publications;
}
