// Verify the ID-keyed MARCOS snapshot, including the continuous extension.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
import { add, mul, div, cmp, sum, encode, parseRatio, fromNumber, close } from "../shared/exactRational.js";
const ids = (v) => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "string" && x) && new Set(v).size === v.length;
const vector = (v, n, f) => Array.isArray(v) && v.length === n && v.every(f);
const matrix = (v, n, m, f) => vector(v, n, (r) => vector(r, m, f));
const equalRatios = (actual, expected) => same(actual, expected?.map((v) => v == null ? null : encode(v)) ?? null);
const equalFloats = (actual, expected) => expected === null ? actual === null :
  vector(actual, expected.length, (v, i) => expected[i] == null ? v === null : close(v, expected[i]));

function validate(result) {
  const raw = result?.rawOutput, e = raw?.marcosRanking, u = raw?.marcosUtilities, rows = result?.rankedAlternatives;
  if (e?.version !== 1 || e.variant !== "observed-ai-aai-continuous-v1" || !ids(e.alternativeIds) || !ids(e.criterionIds) || !u) return false;
  const n = e.alternativeIds.length, m = e.criterionIds.length;
  if (!vector(e.weights, m, (w) => Number.isFinite(w) && w >= 0 && w <= 1) || !e.weights.some((w) => w > 0)
    || !vector(e.directions, m, (d) => ["min","max"].includes(d))
    || !matrix(e.exactMatrix, n, m, (v) => typeof v === "string")
    || !matrix(raw.collective_matrix, n, m, Number.isFinite)
    || !vector(raw.collective_scores, n, Number.isFinite) || !vector(rows, n, (r) => r && typeof r === "object")) return false;
  const x = e.exactMatrix.map((row) => row.map(parseRatio)), w = e.weights.map(fromNumber);
  if (x.some((row, i) => row.some((v, j) => !close(raw.collective_matrix[i][j], v)))) return false;
  const states = w.map(([a], j) => !a ? "inactive" : x.every((r) => cmp(r[j], x[0][j]) === 0) ? "constant" : "active");
  const active = states.flatMap((s, j) => s === "active" ? [j] : []);
  const keep = active.length ? active : states.flatMap((s, j) => s === "constant" ? [j] : []);
  if (!same(u.criterionStates, states) || !same(u.retainedIndices, keep)) return false;
  const ideal = keep.map((j) => x.map((r) => r[j]).reduce((a,b) => cmp(a,b) * (e.directions[j] === "max" ? 1 : -1) >= 0 ? a : b));
  const anti = keep.map((j) => x.map((r) => r[j]).reduce((a,b) => cmp(a,b) * (e.directions[j] === "max" ? 1 : -1) <= 0 ? a : b));
  if (!equalFloats(u.ideal, ideal) || !equalFloats(u.antiIdeal, anti)
    || !same(raw.matrix_used, raw.collective_matrix.map((r) => keep.map((j) => r[j])))
    || !same(raw.weights_used, keep.map((j) => e.weights[j]))) return false;
  const valid = keep.every((j, k) => e.directions[j] === "min" ? x.every((r) => r[j][0] > 0n)
    : x.every((r) => r[j][0] >= 0n) && ideal[k][0] > 0n);
  if ((!valid && active.length) || u.scaleDefined !== valid) return false;
  let scores, modes;
  if (valid) {
    const normalized = x.map((r) => keep.map((j,k) => e.directions[j] === "max" ? div(r[j],ideal[k]) : div(ideal[k],r[j])));
    const weighted = normalized.map((r) => r.map((v,k) => mul(v,w[keep[k]])));
    const iw = keep.map((j) => w[j]);
    const aw = keep.map((j,k) => mul(w[j],e.directions[j] === "max" ? div(anti[k],ideal[k]) : div(ideal[k],anti[k])));
    const totals = weighted.map(sum), a = sum(iw), b = sum(aw);
    if (!a[0]) return false;
    const denominator = sum([mul(a,a),mul(a,b),mul(b,b)]);
    scores = totals.map((s) => div(mul(s,add(a,b)),denominator));
    const kp = totals.map((s) => div(s,a)), km = totals.map((s) => b[0] ? div(s,b) : null);
    const fp = km.map((q,i) => q && sum([kp[i],q])[0] ? div(q,sum([kp[i],q])) : null);
    const fm = kp.map((p,i) => km[i] && sum([p,km[i]])[0] ? div(p,sum([p,km[i]])) : null);
    modes = totals.map((s) => !b[0] || !s[0] ? "continuous-extension" : "original");
    if (!same(u.exactNormalizedMatrix, normalized.map((r) => r.map(encode)))
      || !same(u.exactWeightedMatrix, weighted.map((r) => r.map(encode)))
      || !vector(u.normalizedMatrix,n,(r,i) => equalFloats(r,normalized[i]))
      || !vector(u.weightedMatrix,n,(r,i) => equalFloats(r,weighted[i]))
      || !equalFloats(u.idealWeighted,iw) || !equalFloats(u.antiIdealWeighted,aw)
      || !equalRatios(u.exactIdealWeighted,iw) || !equalRatios(u.exactAntiIdealWeighted,aw)
      || !equalFloats(u.totals,totals) || !equalRatios(u.exactTotals,totals)
      || u.exactIdealTotal !== encode(a) || u.exactAntiIdealTotal !== encode(b)
      || !close(u.idealTotal,a) || !close(u.antiIdealTotal,b)
      || !equalRatios(u.exactKPlus,kp) || !equalRatios(u.exactKMinus,km)
      || !equalRatios(u.exactFPlus,fp) || !equalRatios(u.exactFMinus,fm)) return false;
  } else {
    scores = Array.from({ length: n }, () => [2n,3n]);
    modes = Array(n).fill("dss-flat-convention");
    if (["normalizedMatrix","weightedMatrix","exactNormalizedMatrix","exactWeightedMatrix","idealWeighted","antiIdealWeighted",
      "exactIdealWeighted","exactAntiIdealWeighted","totals","idealTotal","antiIdealTotal","exactTotals","exactIdealTotal",
      "exactAntiIdealTotal","exactKPlus","exactKMinus","exactFPlus","exactFMinus"].some((k) => u[k] !== null)) return false;
  }
  if (!same(u.utilityModes,modes) || !equalRatios(e.exactScores,scores) || !equalFloats(raw.collective_scores,scores)) return false;
  const order = Array.from({ length: n }, (_,i) => i).sort((a,b) => -cmp(scores[a],scores[b]) ||
    (e.alternativeIds[a] < e.alternativeIds[b] ? -1 : e.alternativeIds[a] > e.alternativeIds[b] ? 1 : 0));
  const ranks = Array(n);
  order.forEach((i,p) => { ranks[i] = p && cmp(scores[i],scores[order[p-1]]) === 0 ? ranks[order[p-1]] : p+1; });
  if (!same(raw.collective_ranking,order) || !same(e.ranks,ranks)) return false;
  for (let p = 0; p < n; p++) {
    const i = order[p], row = rows[p];
    if (row.alternativeId !== e.alternativeIds[i] || row.rank !== ranks[i] || row.score !== raw.collective_scores[i]) return false;
  }
  const leaders = order.filter((i) => ranks[i] === 1), last = order.filter((i) => ranks[i] === ranks[order.at(-1)]);
  const status = leaders.length === n ? "no-discrimination" : leaders.length > 1 ? "shared-lead" : "ranked";
  const li = status === "no-discrimination" ? [] : leaders, ti = status === "no-discrimination" ? [] : last;
  return e.status === status && same(e.leaderIndices,li) && same(e.lastIndices,ti)
    && same(e.leaderIds,li.map((i) => e.alternativeIds[i])) && same(e.lastIds,ti.map((i) => e.alternativeIds[i]));
}
export function isValidMarcosRankingEvidence(result) {
  try { return validate(result); } catch { return false; }
}
