// Only the persisted WASPAS version establishes its ranks and score scale.
const scale = 10n**60n;
function decimal(s) {
  if (typeof s !== "string" || s.length > 500 || !/^\d+(?:\.\d+)?$/.test(s) || !Number.isFinite(Number(s))) return null;
  const [whole, part = ""] = s.split(".");
  return BigInt(whole)*scale + BigInt((part + "0".repeat(60)).slice(0,60));
}
const abs = (v) => v < 0n ? -v : v;
const close = (a,b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b) <= 3e-13*Math.max(1,Math.abs(a),Math.abs(b));
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
export function selectWaspasDecoration(execution, ranking) {
  const raw = execution?.rawOutput, e = raw?.waspasRanking, c = raw?.waspasComponents;
  const ids = e?.alternativeIds, order = raw?.collective_ranking, scores = raw?.collective_scores;
  if (e?.version !== 1 || e.variant !== "dss-range-1-to-2-v1" || e.tolerance !== "1e-28"
    || !Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== "string" || !id) || new Set(ids).size !== ids.length
    || !Array.isArray(ranking) || ranking.length !== ids.length || !Array.isArray(order) || order.length !== ids.length
    || new Set(order).size !== ids.length || order.some((i) => !Number.isInteger(i) || i < 0 || i >= ids.length)
    || !Array.isArray(scores) || scores.length !== ids.length || !Array.isArray(e.scoreDecimals)
    || e.scoreDecimals.length !== ids.length || !Array.isArray(e.ranks) || e.ranks.length !== ids.length
    || !Array.isArray(e.criterionIds) || !e.criterionIds.length || new Set(e.criterionIds).size !== e.criterionIds.length
    || !Array.isArray(e.weights) || e.weights.length !== e.criterionIds.length
    || e.weights.some((w) => !Number.isFinite(w) || w < 0 || w > 1)
    || !Array.isArray(e.directions) || e.directions.length !== e.criterionIds.length || e.directions.some((d) => !["min","max"].includes(d))
    || !c || !Array.isArray(c.wsm) || c.wsm.length !== ids.length || !Array.isArray(c.wpm) || c.wpm.length !== ids.length
    || !Number.isFinite(e.lambda) || e.lambda < 0 || e.lambda > 1 || raw.lambda !== e.lambda) return null;
  const exact = e.scoreDecimals.map(decimal);
  if (exact.some((v) => v === null)) return null;
  const sorted = ids.map((_,i) => i).sort((a,b) => exact[a] > exact[b] ? -1 : exact[a] < exact[b] ? 1 : 0);
  const groups = [];
  for (const i of sorted) {
    const anchor = groups.at(-1)?.[0], mag = anchor === undefined || exact[anchor] < scale ? scale : exact[anchor];
    if (anchor === undefined || abs(exact[anchor]-exact[i])*10n**28n > mag) groups.push([]);
    groups.at(-1).push(i);
  }
  const ranks = Array(ids.length);
  let p = 0;
  for (const g of groups) {
    for (const i of g) ranks[i] = p+1;
    if (order.slice(p,p+g.length).some((i) => !g.includes(i))) return null;
    p += g.length;
  }
  if (!same(e.ranks,ranks)) return null;
  const status = groups.length === 1 ? "no-discrimination" : groups[0].length > 1 ? "shared-lead" : "ranked";
  const leaders = status === "no-discrimination" ? [] : order.filter((i) => ranks[i] === 1);
  const last = status === "no-discrimination" ? [] : order.filter((i) => ranks[i] === ranks[order.at(-1)]);
  if (e.status !== status || !same(e.leaderIndices,leaders) || !same(e.lastIndices,last)
    || !same(e.leaderIds,leaders.map((i) => ids[i])) || !same(e.lastIds,last.map((i) => ids[i]))) return null;
  for (let k = 0; k < order.length; k++) {
    const i = order[k], row = ranking[k];
    if (!close(scores[i],Number(e.scoreDecimals[i])) || !close(scores[i],e.lambda*c.wsm[i]+(1-e.lambda)*c.wpm[i])
      || row?.id !== ids[i] || row.score !== scores[i] || row.position !== ranks[i]) return null;
  }
  return ranking.map((r) => r.position);
}
