// Validate the recorded flow evidence before accepting a new execution.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const close = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b) <= 1e-12;
const vector = (a, n, test) => Array.isArray(a) && a.length === n && a.every(test);
const matrix = (a, n, m, test) => vector(a, n, (r) => vector(r, m, test));
const ids = (a) => Array.isArray(a) && a.length > 0 && a.every((v) => typeof v === "string" && v.length) && new Set(a).size === a.length;
const unit = (v) => Number.isFinite(v) && v >= 0 && v <= 1;
const signed = (v) => Number.isFinite(v) && v >= -1-1e-12 && v <= 1+1e-12;
const sum = (a) => a.reduce((x,y) => x+y,0);
function weightsAt(p,t) {
  const raw=p.lower.map((v,j) => v*(1-t)+p.upper[j]*t);
  const scale=Math.max(...raw);
  const w=scale ? raw.map((v) => v/scale) : raw;
  const total = sum(w);
  return total ? w.map((v) => v/total) : null;
}
function ranking(scores, ids) {
  const sorted = ids.map((_,i) => i).sort((a,b) => scores[b]-scores[a] || (ids[a]<ids[b]?-1:ids[a]>ids[b]?1:0));
  const groups = [];
  for (const i of sorted) {
    if (!groups.length || Math.abs(scores[i]-scores[groups.at(-1)[0]]) > 1e-12) groups.push([i]);
    else groups.at(-1).push(i);
  }
  const ranks = Array(ids.length); let pos = 1;
  for (const group of groups) {
    group.sort((a,b) => ids[a]<ids[b]?-1:ids[a]>ids[b]?1:0);
    group.forEach((i) => { ranks[i] = pos; }); pos += group.length;
  }
  return { order: groups.flat(), ranks };
}
function validate(result) {
  const raw = result?.rawOutput, e = raw?.prometheeViRanking, f = raw?.prometheeViFlows, p = e?.parameters;
  if (e?.version !== 1 || e.variant !== "dss-diagonal-midpoint-net-flow-v1" || f?.version !== 1
    || !ids(e.alternativeIds) || !ids(e.criterionIds) || !p) return false;
  const n=e.alternativeIds.length, m=e.criterionIds.length;
  if (n<2 || !matrix(e.matrix,n,m,Number.isFinite) || !matrix(raw.collective_matrix,n,m,Number.isFinite)
    || !same(e.matrix,raw.collective_matrix) || !same(raw.matrix_used,raw.collective_matrix)
    || !["q","p","s","lower","upper"].every((k) => vector(p[k],m,(v) => Number.isFinite(v) && v>=0))
    || !vector(p.f,m,(v) => /^t[1-7]$/.test(v)) || !Number.isInteger(p.iterations) || p.iterations<1
    || p.lower.some((v,j) => v>p.upper[j]) || !p.upper.some((v) => v>0)
    || p.f.some((v,j) => (["t4","t5"].includes(v) && p.p[j]<p.q[j]) || (v==="t6" && p.s[j]<=0))
    || !vector(e.referenceWeights,m,unit) || !close(sum(e.referenceWeights),1)
    || !matrix(f.criterionFlows,n,m,signed)
    || !(f.preferenceMatrices===null && f.omitted?.preferenceMatrices===true && m*n*n>100000
      || vector(f.preferenceMatrices,m,(a) => matrix(a,n,n,unit)) && f.omitted?.preferenceMatrices===false)
    || !(f.referencePreferences===null && f.omitted?.referencePreferences===true && n*n>10000
      || matrix(f.referencePreferences,n,n,unit) && f.omitted?.referencePreferences===false) || !vector(e.scores,n,signed)
    || !vector(result.rankedAlternatives,n,(r) => r && typeof r === "object")) return false;
  for (let j=0;j<m;j++) {
    if (!close(sum(f.criterionFlows.map((row) => row[j])),0)) return false;
    if (f.preferenceMatrices) for (let a=0;a<n;a++) {
      if (f.preferenceMatrices[j][a][a]!==0) return false;
      const flow=sum(f.preferenceMatrices[j][a].map((v,b) => v-f.preferenceMatrices[j][b][a]))/(n-1);
      if (!close(flow,f.criterionFlows[a][j])) return false;
    }
  }
  const scoreAt = (w) => f.criterionFlows.map((row) => sum(row.map((v,j) => v*w[j])));
  const expected=scoreAt(e.referenceWeights);
  if (!expected.every((v,i) => close(v,e.scores[i]))) return false;
  if (f.referencePreferences && f.preferenceMatrices) for (let a=0;a<n;a++) for (let b=0;b<n;b++)
    if (!close(f.referencePreferences[a][b],sum(e.referenceWeights.map((v,j) => v*f.preferenceMatrices[j][a][b])))) return false;
  if (p.iterations<=10000) {
    const w=Array(m).fill(0);
    for (let i=0;i<p.iterations;i++) {
      const current=weightsAt(p,(i+.5)/p.iterations);
      if (!current) return false;
      current.forEach((v,j) => {w[j]+=v/p.iterations;});
    }
    if (!w.every((v,j) => close(v,e.referenceWeights[j]))) return false;
  }
  const rank=ranking(e.scores,e.alternativeIds);
  if (!same(rank.order,e.order) || !same(rank.ranks,e.ranks)) return false;
  for (let p=0;p<n;p++) {
    const i=rank.order[p], row=result.rankedAlternatives[p];
    if (row.alternativeId!==e.alternativeIds[i] || row.rank!==rank.ranks[i] || row.score!==e.scores[i]) return false;
  }
  const leaders=rank.order.filter((i) => rank.ranks[i]===1), last=rank.order.filter((i) => rank.ranks[i]===rank.ranks[rank.order.at(-1)]);
  const status=leaders.length===n?"no-discrimination":leaders.length>1?"shared-lead":"ranked";
  if (e.status!==status || !same(e.leaderIds,status==="no-discrimination"?[]:leaders.map((i) => e.alternativeIds[i]))
    || !same(e.lastIds,status==="no-discrimination"?[]:last.map((i) => e.alternativeIds[i]))
    || !vector(f.pathSamples,21,(s) => s && Number.isFinite(s.t))) return false;
  return f.pathSamples.every((s,i) => {
    if (s.t!==i/20) return false;
    const w=weightsAt(p,i/20);
    if (!w) return s.scores===null && s.ranks===null;
    const values=scoreAt(w);
    return vector(s.scores,n,signed) && values.every((v,j) => close(v,s.scores[j]))
      && same(ranking(s.scores,e.alternativeIds).ranks,s.ranks);
  });
}
export function isValidPrometheeViRankingEvidence(result) {
  try { return validate(result); } catch { return false; }
}
