export const parseLabWeight = (text) => typeof text === "string" && text.trim() !== "" && Number.isFinite(Number(text))
  && Number(text) >= 0 && Number(text) <= 1 ? Number(text) : null;

export function parseLabWeights(values) {
  const weights = values.map(parseLabWeight);
  return weights.every((weight) => weight !== null) && Math.abs(weights.reduce((a, b) => a + b, 0) - 1) <= 1e-12
    ? weights : null;
}
