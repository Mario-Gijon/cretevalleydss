// Validate the persisted DSS range variant and its competition ranks.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ids = (v) => Array.isArray(v) && v.length > 0 && v.every((s) => typeof s === "string" && s.length) && new Set(v).size === v.length;
const vector = (v, n, test = Number.isFinite) => Array.isArray(v) && v.length === n && v.every(test);
const matrix = (v, n, m, test) => Array.isArray(v) && v.length === n && v.every((r) => vector(r, m, test));
const fraction = (s) => {
  if (typeof s !== "string" || s.length > 2048 || !/^-?\d+\/[1-9]\d*$/.test(s)) return null;
  try { const [n,d] = s.split("/").map(BigInt); return { n,d }; } catch { return null; }
};
const cmp = (a,b) => a.n*b.d < b.n*a.d ? -1 : a.n*b.d > b.n*a.d ? 1 : 0;
const sub = (a,b) => ({ n: a.n*b.d-b.n*a.d, d: a.d*b.d });
const norm = (v,lo,hi) => {
  const a = sub(v,lo), b = sub(hi,lo);
  return { n: a.n*b.d + a.d*b.n, d: a.d*b.n };
};
const approx = (r) => Number(r.n * 100000000000000000n / r.d) / 1e17;
function numericValue(r) {
  const sign = r.n < 0n ? -1 : 1, n = (r.n < 0n ? -r.n : r.n).toString(), d = r.d.toString();
  if (n === "0") return 0;
  const a = n.slice(0,16), b = d.slice(0,16);
  return sign * Number(a) / Number(b) * 10**(n.length-d.length-a.length+b.length);
}
const close = (a,b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b) <= 3e-13 * Math.max(1, Math.abs(a), Math.abs(b));
const scale = 10n ** 60n;
function decimal(s) {
  if (typeof s !== "string" || s.length > 500 || !/^\d+(?:\.\d+)?$/.test(s)) return null;
  const [whole, part = ""] = s.split(".");
  try { return BigInt(whole)*scale + BigInt((part + "0".repeat(60)).slice(0,60)); } catch { return null; }
}
const abs = (v) => v < 0n ? -v : v;
function groupsFor(scores) {
  const order = scores.map((_,i) => i).sort((a,b) => scores[a] > scores[b] ? -1 : scores[a] < scores[b] ? 1 : 0);
  const groups = [];
  for (const i of order) {
    const anchor = groups.at(-1)?.[0];
    const magnitude = anchor === undefined || scores[anchor] < scale ? scale : scores[anchor];
    if (anchor === undefined || abs(scores[anchor]-scores[i])*10n**28n > magnitude) groups.push([]);
    groups.at(-1).push(i);
  }
  return groups;
}

export function isValidWaspasRankingEvidence(result) {
  const raw = result?.rawOutput, e = raw?.waspasRanking, c = raw?.waspasComponents, rows = result?.rankedAlternatives;
  if (e?.version !== 1 || e.variant !== "dss-range-1-to-2-v1" || e.tolerance !== "1e-28"
    || !ids(e.alternativeIds) || !ids(e.criterionIds) || !c) return false;
  const n = e.alternativeIds.length, m = e.criterionIds.length;
  if (!vector(e.weights,m,(v) => Number.isFinite(v) && v >= 0 && v <= 1) || !e.weights.some((v) => v > 0)
    || !vector(e.directions,m,(v) => ["min","max"].includes(v)) || !Number.isFinite(e.lambda) || e.lambda < 0 || e.lambda > 1
    || raw.lambda !== e.lambda || !matrix(e.exactMatrix,n,m,(v) => Boolean(fraction(v)))
    || !matrix(raw.collective_matrix,n,m,Number.isFinite) || !Array.isArray(rows) || rows.length !== n
    || !vector(c.criterionStates,m,(v) => ["active","constant","inactive"].includes(v))
    || !matrix(c.normalizedMatrix,n,m,(v) => v === null || Number.isFinite(v) && v >= 1 && v <= 2)
    || !matrix(c.exactNormalizedMatrix,n,m,(v) => v === null || Boolean(fraction(v)))
    || !vector(c.wsm,n) || !vector(c.wpm,n) || !vector(c.combined,n) || !vector(e.scoreDecimals,n,(v) => decimal(v) !== null)
    || !vector(c.wsmDecimals,n,(v) => decimal(v) !== null) || !vector(c.wpmDecimals,n,(v) => decimal(v) !== null)
    || !vector(raw.collective_scores,n) || !same(raw.collective_scores,raw.waspas_scores)
    || !same(raw.collective_scores,c.combined) || !same(raw.wsm_scores,c.wsm) || !same(raw.wpm_scores,c.wpm)) return false;
  const x = e.exactMatrix.map((row) => row.map(fraction));
  if (x.some((row,i) => row.some((v,j) => {
    const expected = numericValue(v), actual = raw.collective_matrix[i][j];
    return !Number.isFinite(expected) || Math.abs(expected-actual) > Math.max(Number.MIN_VALUE, 3e-15*Math.max(Math.abs(expected),Math.abs(actual)));
  }))) return false;
  const retained = [];
  for (let j = 0; j < m; j++) {
    const col = x.map((r) => r[j]).sort(cmp), lo = col[0], hi = col.at(-1), varying = cmp(lo,hi) !== 0;
    const state = !e.weights[j] ? "inactive" : varying ? "active" : "constant";
    if (c.criterionStates[j] !== state) return false;
    if (state === "active") retained.push(j);
    for (let i = 0; i < n; i++) {
      if (!varying) {
        if (c.normalizedMatrix[i][j] !== null || c.exactNormalizedMatrix[i][j] !== null) return false;
      } else {
        const expected = norm(e.directions[j] === "max" ? x[i][j] : sub(hi,x[i][j]),
          e.directions[j] === "max" ? lo : { n: 0n, d: 1n },
          e.directions[j] === "max" ? hi : sub(hi,lo));
        const actual = fraction(c.exactNormalizedMatrix[i][j]);
        if (!actual || cmp(expected,actual) !== 0 || !close(c.normalizedMatrix[i][j],approx(actual))) return false;
      }
    }
  }
  const weight = retained.reduce((s,j) => s+e.weights[j],0);
  if (!same(retained,c.retainedIndices) || c.scaleDefined !== Boolean(retained.length) || !close(c.effectiveWeight,weight)
    || !same(raw.weights_used,retained.map((j) => e.weights[j]))
    || !same(raw.matrix_used,raw.collective_matrix.map((r) => retained.map((j) => r[j])))) return false;
  for (let i = 0; i < n; i++) {
    const a = retained.length ? retained.reduce((s,j) => s + c.normalizedMatrix[i][j]*e.weights[j],0) : 1;
    const g = retained.length ? retained.reduce((p,j) => p * c.normalizedMatrix[i][j]**e.weights[j],1) : 1;
    const q = e.lambda*a+(1-e.lambda)*g;
    if (!close(c.wsm[i],a) || !close(c.wpm[i],g) || !close(c.combined[i],q)
      || !close(Number(c.wsmDecimals[i]),a) || !close(Number(c.wpmDecimals[i]),g)
      || !close(Number(e.scoreDecimals[i]),q)) return false;
  }
  const groups = groupsFor(e.scoreDecimals.map(decimal)), order = raw.collective_ranking;
  if (!Array.isArray(order) || order.length !== n || new Set(order).size !== n
    || order.some((i) => !Number.isInteger(i) || i < 0 || i >= n)) return false;
  const ranks = Array(n);
  let p = 0;
  for (const group of groups) {
    for (const i of group) ranks[i] = p+1;
    if (order.slice(p,p+group.length).some((i) => !group.includes(i))) return false;
    p += group.length;
  }
  if (!same(e.ranks,ranks)) return false;
  for (let k = 0; k < n; k++) {
    const i = order[k], row = rows[k];
    if (!row || row.alternativeId !== e.alternativeIds[i] || row.rank !== ranks[i]
      || row.score !== raw.collective_scores[i] || !close(row.score,Number(e.scoreDecimals[i]))) return false;
  }
  const status = groups.length === 1 ? "no-discrimination" : groups[0].length > 1 ? "shared-lead" : "ranked";
  const leaders = status === "no-discrimination" ? [] : order.filter((i) => ranks[i] === 1);
  const last = status === "no-discrimination" ? [] : order.filter((i) => ranks[i] === ranks[order.at(-1)]);
  return e.status === status && same(e.leaderIndices,leaders) && same(e.lastIndices,last)
    && same(e.leaderIds,leaders.map((i) => e.alternativeIds[i])) && same(e.lastIds,last.map((i) => e.alternativeIds[i]));
}
