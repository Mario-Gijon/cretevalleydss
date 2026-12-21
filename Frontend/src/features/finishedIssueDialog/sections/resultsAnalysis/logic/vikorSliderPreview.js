import { readOnlyVikorSummary } from "./vikorPreviewSummary.js";

// VIKOR's strategy varies with the official shortfalls held fixed. This is
// presentation only. The native solver confirms every saveable setting.
export function buildVikorSliderPreview(contract, execution) {
  if (!contract || contract.lines.length > 256) return () => null;
  const official = readOnlyVikorSummary(contract, execution, contract.v);
  if (!official?.official) return () => null;
  const asData = (v, rows) => ({ v, ranking: rows.map((r) => ({
    id: r.id, name: r.name, rank: r.position, score: r.score,
  })) });
  const base = asData(contract.v, official.ranking);
  const { ds, dr, lines } = contract;
  const maxS = Math.max(...lines.map((l) => Math.abs(l.rawS)));
  const maxR = Math.max(...lines.map((l) => Math.abs(l.rawR)));
  // A small range magnifies error in the persisted floating shortfalls.
  // Never infer exact ties from floats. Ask the server for close results.
  const sError = ds > 0 ? maxS / ds : Infinity;
  const rError = dr > 0 ? maxR / dr : Infinity;
  const calculate = (v) => {
    if (!Number.isFinite(v) || v < 0 || v > 1) return null;
    if (v === contract.v) return base;
    const bound = Math.max(1e-10, 64 * Number.EPSILON *
      (1 + (v > 0 ? sError : 0) + (v < 1 ? rError : 0)));
    if (!Number.isFinite(bound) || bound >= 1) return null;
    const rows = lines.map((l) => ({ id: l.id, name: l.name, q: v * l.s + (1 - v) * l.r }))
      .sort((a, b) => a.q - b.q || a.id.localeCompare(b.id));
    if (rows.some((r, i) => !Number.isFinite(r.q) || r.q < 0 || r.q > 1
      || (i > 0 && r.q - rows[i - 1].q <= bound))) return null;
    return asData(v, rows.map((r, i) => ({ ...r, position: i + 1, score: 1 - r.q })));
  };
  const grid = new Map(Array.from({ length: 101 }, (_, i) => [i / 100, calculate(i / 100)]));
  return (v) => grid.has(v) ? grid.get(v) : calculate(v);
}
