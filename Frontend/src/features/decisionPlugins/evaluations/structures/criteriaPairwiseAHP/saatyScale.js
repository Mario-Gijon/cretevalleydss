export const saatyValues = Object.freeze([
  ...Array.from({ length: 8 }, (_, index) => 1 / (9 - index)),
  ...Array.from({ length: 9 }, (_, index) => index + 1),
]);

export const isSaatyComparison = (value) => typeof value === "number" &&
  Number.isFinite(value) && saatyValues.some((allowed) => Math.abs(value - allowed) <= 1e-12);
