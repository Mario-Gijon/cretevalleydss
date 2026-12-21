export function buildSensitivitySeries(contract, entries, index) {
  const ids = [...new Set(contract.colorIds || contract.alternativeIds)].sort((a, b) => String(a).localeCompare(String(b)));
  const ordered = [...entries].sort((a, b) => a.weights[index] - b.weights[index]);
  return contract.alternativeIds.map((id, i) => {
    const hue = ((205 + ids.indexOf(id) * 137.508) % 360).toFixed(3);
    const color = `hsl(${hue}, 72%, 54%)`;
    return {
      label: contract.alternatives[i], id, borderColor: color, backgroundColor: color,
      data: ordered.map((entry) => ({ x: entry.weights[index], y: entry.scores[i] })),
      parsing: false, borderWidth: 2, tension: 0, pointRadius: 0, pointHoverRadius: 0,
      pointHitRadius: 7, borderDash: [], spanGaps: false, showLine: ordered.length > 1,
    };
  });
}
