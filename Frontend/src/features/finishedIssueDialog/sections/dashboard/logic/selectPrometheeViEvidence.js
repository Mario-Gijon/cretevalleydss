// Only the versioned reference flows can establish official tie groups.
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
export function selectPrometheeViDecoration(execution, ranking) {
  const e=execution?.rawOutput?.prometheeViRanking, f=execution?.rawOutput?.prometheeViFlows;
  if (e?.version!==1 || e.variant!=="dss-diagonal-midpoint-net-flow-v1" || f?.version!==1
    || !Array.isArray(ranking) || !Array.isArray(e.alternativeIds) || e.alternativeIds.length!==ranking.length
    || new Set(e.alternativeIds).size!==ranking.length || !Array.isArray(e.order) || e.order.length!==ranking.length
    || new Set(e.order).size!==ranking.length || !Array.isArray(e.ranks) || e.ranks.length!==ranking.length
    || !Array.isArray(e.scores) || e.scores.length!==ranking.length || !Array.isArray(e.criterionIds)
    || !e.criterionIds.length || !Array.isArray(e.referenceWeights) || e.referenceWeights.length!==e.criterionIds.length
    || !e.referenceWeights.every((w) => Number.isFinite(w) && w>=0 && w<=1)
    || Math.abs(e.referenceWeights.reduce((a,b) => a+b,0)-1)>1e-12
    || !Array.isArray(f.criterionFlows) || f.criterionFlows.length!==ranking.length) return null;
  const n=ranking.length, m=e.criterionIds.length;
  if (f.criterionFlows.some((row) => !Array.isArray(row) || row.length!==m || row.some((v) => !Number.isFinite(v) || Math.abs(v)>1+1e-12))) return null;
  const sorted=Array.from({length:n},(_,i) => i).sort((a,b) => e.scores[b]-e.scores[a] || (e.alternativeIds[a]<e.alternativeIds[b]?-1:1));
  const groups=[];
  for (const i of sorted) {
    if (!groups.length || Math.abs(e.scores[i]-e.scores[groups.at(-1)[0]])>1e-12) groups.push([i]);
    else groups.at(-1).push(i);
  }
  const ranks=Array(n); let pos=1;
  for (const group of groups) {
    group.sort((a,b) => e.alternativeIds[a]<e.alternativeIds[b]?-1:1);
    group.forEach((i) => {ranks[i]=pos;}); pos+=group.length;
  }
  const order=groups.flat();
  if (!same(order,e.order) || !same(ranks,e.ranks)) return null;
  for (let p=0;p<n;p++) {
    const i=order[p], row=ranking[p], score=e.scores[i];
    const expected=f.criterionFlows[i].reduce((s,v,j) => s+v*e.referenceWeights[j],0);
    if (!Number.isFinite(score) || Math.abs(score)>1+1e-12 || Math.abs(score-expected)>1e-12
      || row?.id!==e.alternativeIds[i] || row.position!==ranks[i] || row.score!==score) return null;
  }
  const leaders=order.filter((i) => ranks[i]===1), last=order.filter((i) => ranks[i]===ranks[order.at(-1)]);
  const status=leaders.length===n?"no-discrimination":leaders.length>1?"shared-lead":"ranked";
  if (e.status!==status || !same(e.leaderIds,status==="no-discrimination"?[]:leaders.map((i) => e.alternativeIds[i]))
    || !same(e.lastIds,status==="no-discrimination"?[]:last.map((i) => e.alternativeIds[i]))) return null;
  return ranking.map((r) => r.position);
}
