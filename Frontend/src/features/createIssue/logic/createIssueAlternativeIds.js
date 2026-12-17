let fallbackCounter = 0;

export const isGisAlternative = (item) => item?.gisSource?.provider === "cretevalley-gis"
  && Boolean(item.gisSource.publicationId && item.gisSource.geometryId);

export const hasManualAlternatives = (alternatives) =>
  (Array.isArray(alternatives) ? alternatives : []).some((item) => !isGisAlternative(item));

const buildAlternativeId = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  fallbackCounter += 1;
  return `alternative_${fallbackCounter}`;
};

export const normalizeCreateIssueAlternatives = (alternatives) =>
  (Array.isArray(alternatives) ? alternatives : []).flatMap((alternative) => {
    if (typeof alternative === "string") {
      const name = alternative.trim();
      return name ? [{ id: buildAlternativeId(), name, description: "" }] : [];
    }
    if (!alternative || typeof alternative !== "object" || Array.isArray(alternative)) {
      return [];
    }
    const name = typeof alternative.name === "string" ? alternative.name : "";
    if (!name.trim()) return [];
    const id = typeof alternative.id === "string" && alternative.id.trim()
      ? alternative.id
      : buildAlternativeId();
    const gisSource = alternative.gisSource && typeof alternative.gisSource === "object"
      && alternative.gisSource.provider === "cretevalley-gis"
      && typeof alternative.gisSource.publicationId === "string"
      && typeof alternative.gisSource.geometryId === "string"
      ? {
        provider: "cretevalley-gis",
        publicationId: alternative.gisSource.publicationId,
        geometryId: alternative.gisSource.geometryId,
        ...(Array.isArray(alternative.gisSource.publicationIds)
          ? { publicationIds: [...new Set([alternative.gisSource.publicationId, ...alternative.gisSource.publicationIds.filter((item) => typeof item === "string")])] }
          : {}),
        ...(alternative.gisSource.draftManaged === true && { draftManaged: true }),
        ...(typeof alternative.gisSource.projectId === "string" && { projectId: alternative.gisSource.projectId }),
        originalName: typeof alternative.gisSource.originalName === "string" ? alternative.gisSource.originalName : name,
        criterionValues: Array.isArray(alternative.gisSource.criterionValues)
          ? alternative.gisSource.criterionValues.filter((item) => item && typeof item === "object").map((item) => ({
            criterionId: String(item.criterionId || ""),
            ...(typeof item.name === "string" && { name: item.name }),
            ...(typeof item.description === "string" && { description: item.description }),
            ...(typeof item.definitionAvailable === "boolean" && { definitionAvailable: item.definitionAvailable }),
            value: typeof item.value === "number" && Number.isFinite(item.value) ? item.value : null,
            unit: typeof item.unit === "string" ? item.unit : "",
            status: typeof item.status === "string" ? item.status : "insufficient_data",
          }))
          : [],
      }
      : null;
    return [{
      id,
      name,
      description: typeof alternative.description === "string" ? alternative.description : "",
      ...(gisSource ? { gisSource } : {}),
    }];
  });

export const buildCreateIssueAlternativeId = buildAlternativeId;
