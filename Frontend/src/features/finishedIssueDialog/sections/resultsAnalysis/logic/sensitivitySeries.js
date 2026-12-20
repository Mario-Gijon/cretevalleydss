import { buildAlternativeStyles } from "./alternativeIdColor.js";

export function buildSensitivitySeries(contract, entries, index) {
  const styles = buildAlternativeStyles(contract.colorIds || contract.alternativeIds);
  const ordered = [...entries].sort((a, b) => a.weights[index] - b.weights[index]);
  return contract.alternativeIds.map((id, i) => ({
    label: contract.alternatives[i], id,
    borderColor: styles.get(id).color, backgroundColor: styles.get(id).color, pointStyle: styles.get(id).marker,
    data: ordered.map((entry) => ({ x: entry.weights[index], y: entry.scores[i] })),
    parsing: false, borderDash: [6, 4], borderWidth: 2, tension: 0,
    pointRadius: 4, pointHoverRadius: 6, pointHitRadius: 7, showLine: ordered.length > 1,
  }));
}
