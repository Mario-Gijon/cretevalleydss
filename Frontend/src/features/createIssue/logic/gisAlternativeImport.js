export const normalizeGisAlternativeName = (value) => String(value || "").trim().replace(/\s+/g, " ");

export const validateGisAlternativeImportNames = ({ alternatives, selectedGeometryIds, names, existingAlternatives }) => {
  const errors = {};
  const selected = alternatives.filter((item) => selectedGeometryIds.includes(item.geometryId));
  const existingNames = new Set(existingAlternatives
    .filter((item) => !item.gisSource?.geometryId || !selectedGeometryIds.includes(item.gisSource.geometryId))
    .map((item) => normalizeGisAlternativeName(item.name)));
  const seen = new Set(existingNames);
  for (const item of selected) {
    const name = normalizeGisAlternativeName(names[item.geometryId] ?? item.name);
    if (!name) errors[item.geometryId] = "A name is required.";
    else if (name.length > 60) errors[item.geometryId] = "Names can contain at most 60 characters.";
    else if (seen.has(name)) errors[item.geometryId] = "This name already exists. Choose another name.";
    else seen.add(name);
  }
  return errors;
};
