// Read-only calculations from validated, execution-specific S/R. No API calls.
const EPS = 1e-10;
const near = (a, b) => Math.abs(a - b) <= EPS;
const finite = (n) => typeof n === "number" && Number.isFinite(n);
const unit = (n) => finite(n) && n >= 0 && n <= 1;

export function readVikorSensitivity(execution) {
  const stage = execution?.stageAnalyses?.alternativeEvaluation ?? execution?.alternativeEvaluationAnalysis;
  const facts = stage?.analysis?.facts;
  if (execution?.modelApiKey !== "vikor" || stage?.apiModelKey !== "vikor" || !facts?.available
    || facts.sourcePhase !== execution.sourcePhase || !unit(facts.v) || !Array.isArray(facts.items)
    || facts.items.length < 2 || facts.items.some((x) => !x?.id || typeof x.name !== "string"
      || !finite(x.s) || !finite(x.r) || !unit(x.q))
    || new Set(facts.items.map((x) => x.id)).size !== facts.items.length) return null;
  const items = [...facts.items].sort((a, b) => a.id.localeCompare(b.id));
  const sMin = Math.min(...items.map((x) => x.s)), rMin = Math.min(...items.map((x) => x.r));
  const ds = Math.max(...items.map((x) => x.s)) - sMin, dr = Math.max(...items.map((x) => x.r)) - rMin;
  const lines = items.map((x) => ({ id: x.id, name: x.name,
    s: ds ? (x.s - sMin) / ds : 0, r: dr ? (x.r - rMin) / dr : 0,
    rawS: x.s, rawR: x.r, q: x.q }));
  const contract = { lines, v: facts.v, ds, dr, flatCriteriaActive: facts.flatCriteriaActive === true,
    canVerifyCompromise: facts.compromise?.status === "verified"
      || (facts.method === "dss_flat_terms_extension" && facts.compromise?.reason === "dss_flat_terms_extension"),
    attemptId: facts.attemptId ?? null,
    sourcePhase: facts.sourcePhase };
  const base = evaluateVikorAt(contract, facts.v);
  if (!base || base.rows.length !== lines.length || base.rows.some((x) => !near(x.q, lines.find((l) => l.id === x.id).q))) return null;
  return contract;
}

export function evaluateVikorAt(contract, v) {
  if (!contract?.lines?.length || !unit(v)) return null;
  const { lines, ds, dr } = contract;
  if (!(v > 0 && ds || v < 1 && dr)) return { status: "no-discrimination", rows: [], compromise: null };
  const rows = lines.map((x) => ({ ...x, q: (ds ? v * x.s : 0) + (dr ? (1 - v) * x.r : 0) }))
    .sort((a, b) => a.q - b.q || a.id.localeCompare(b.id));
  const groups = [];
  for (const row of rows) {
    const group = groups.at(-1);
    if (group && near(group[0].q, row.q)) group.push(row); else groups.push([row]);
  }
  const flat = contract.flatCriteriaActive || (v > 0 && !ds) || (v < 1 && !dr);
  let compromise = null;
  if (!flat && contract.canVerifyCompromise && groups[0].length === 1) {
    const first = rows[0], second = rows[1], threshold = 1 / (rows.length - 1);
    const gap = second.q - first.q;
    const sMin = Math.min(...lines.map((x) => x.rawS)), rMin = Math.min(...lines.map((x) => x.rawR));
    const c2 = first.rawS === sMin || first.rawR === rMin;
    const uncertainStability = !c2 && (near(first.rawS, sMin) || near(first.rawR, rMin));
    // Stored flows are floating-point values. Withhold certification near a
    // condition boundary instead of choosing a side from rounding noise.
    const boundary = rows.slice(1).some((x) => near(x.q - first.q, threshold));
    if (!boundary && !uncertainStability && !(gap >= threshold && !c2 && groups[1]?.length > 1)) {
      const c1 = gap >= threshold;
      const members = c1 ? (c2 ? [first] : [first, second]) : rows.filter((x) => x.q - first.q < threshold);
      compromise = { c1, c2, ids: members.map((x) => x.id) };
    }
  }
  return { status: groups[0].length > 1 ? "shared-lead" : "ready", rows, groups, flat, compromise };
}

// Q is affine in v. Solve pairwise intersections and advantage boundaries.
// These are analytical roots in floating-point precision, not a sampled grid.
export function vikorCrossings(contract) {
  if (!contract?.lines) return [];
  const { lines } = contract, threshold = 1 / (lines.length - 1), roots = [];
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const a = lines[i], b = lines[j];
    const intercept = a.r - b.r, slope = (a.s - a.r) - (b.s - b.r);
    if (slope === 0) continue;
    for (const [kind, target] of [["order", 0], ["advantage", threshold], ["advantage", -threshold]]) {
      const v = (target - intercept) / slope;
      if (v > 0 && v < 1 && Number.isFinite(v)) roots.push({ v, kind, ids: [a.id, b.id] });
    }
  }
  return roots.sort((a, b) => a.v - b.v || a.kind.localeCompare(b.kind));
}
