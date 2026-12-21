export function withWaspasProfileDirections(descriptor, execution) {
  if (descriptor?.key !== "waspas-normalized-profile") return descriptor;
  const evidence = execution?.rawOutput?.waspasRanking;
  if (evidence?.version !== 1 || evidence.variant !== "dss-range-1-to-2-v1"
    || !Array.isArray(evidence.criterionIds) || !Array.isArray(evidence.directions)
    || evidence.criterionIds.length !== evidence.directions.length || !Array.isArray(descriptor.data?.columns)) return descriptor;
  const directions = new Map(evidence.criterionIds.map((id, i) => [id, evidence.directions[i]]));
  return { ...descriptor, data: { ...descriptor.data, columns: descriptor.data.columns.map((column) => ({
    ...column, direction: ["max", "min"].includes(directions.get(column.key)) ? directions.get(column.key) : undefined,
  })) } };
}
