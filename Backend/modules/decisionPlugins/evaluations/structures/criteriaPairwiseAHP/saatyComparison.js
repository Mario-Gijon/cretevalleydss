const values = [...Array.from({ length: 9 }, (_, i) => i + 1),
  ...Array.from({ length: 8 }, (_, i) => 1 / (i + 2))];

export const isSaatyComparison = (value) =>
  typeof value === "number" && Number.isFinite(value) &&
  values.some((allowed) => Math.abs(value - allowed) <= 1e-12);
