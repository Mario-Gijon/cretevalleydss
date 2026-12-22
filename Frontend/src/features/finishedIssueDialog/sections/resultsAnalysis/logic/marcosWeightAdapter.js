import { readNumericSensitivity } from "../../../../../services/numericSensitivity.service.js";
import { validNumericSamples } from "../components/NumericWeightSensitivity.jsx";

const unit = value => Number.isFinite(value) && value >= 0 && value <= 1;

export function supportsMarcosWeightView(payload, facts) {
  const { items, criteria } = facts ?? {};
  return Boolean(/^[a-f\d]{24}$/i.test(payload?.issue?.id ?? "") && facts?.available
    && typeof facts.attemptId === "string" && /^[a-f\d]{24}$/i.test(facts.attemptId)
    && Array.isArray(items) && items.length >= 2 && items.length <= 64
    && items.every(a => typeof a?.id === "string" && a.id && a.id.length <= 128 && typeof a.name === "string"
      && unit(a.score) && Number.isInteger(a.rank) && a.rank >= 1 && a.rank <= items.length)
    && new Set(items.map(a => a.id)).size === items.length
    && Array.isArray(criteria) && criteria.length >= 2 && criteria.length <= 32
    && items.length * criteria.length * 102 <= 10000
    && criteria.every(c => typeof c?.id === "string" && c.id && c.id.length <= 128 && typeof c.name === "string" && unit(c.weight))
    && new Set(criteria.map(c => c.id)).size === criteria.length
    && Math.abs(criteria.reduce((sum, c) => sum + c.weight, 0) - 1) <= 0.0015
    && criteria.some(c => c.weight > 0));
}

export function marcosWeightAdapter(payload, facts, colorIds) {
  const criteria = supportsMarcosWeightView(payload, facts) ? facts.criteria : [];
  return { criteria, alternatives: facts?.items ?? [], colorIds,
    spec: { metricName: "MARCOS utility", metricLabel: "MARCOS utility", preference: "higher", min: 0, max: 1,
      info: "Both observed references are recalculated at each sample. Other weights retain their relative proportions. If all other weights are zero, the remainder is shared equally. Undefined normalization leaves gaps. Tooltips show exact samples; connecting lines do not establish intermediate values." },
    async read(criterion, token, signal) {
      const response = await readNumericSensitivity("marcos", payload.issue.id, { criterionId: criterion.id,
        executionAttemptId: facts.attemptId, snapshotHash: token?.snapshotHash }, signal);
      if (response?.status === 409) return { status: "stale" };
      const data = response?.data;
      if (!response?.success || !Array.isArray(data?.samples) || data.samples.some(s => !s || typeof s !== "object")
        || !validNumericSamples(data, criterion, facts, "marcos")) return null;
      if (token && token.snapshotHash !== data.base.snapshotHash) return { status: "stale" };
      const grid = [...new Set([...Array.from({ length: 101 }, (_, i) => i / 100), criterion.weight])].sort((a, b) => a - b);
      if (data.samples.length !== grid.length || data.samples.some((s, i) => s.weight !== grid[i])) return null;
      return { token: data.base, partial: data.samples.some(s => s.status === "undefined"),
        entries: data.samples.map(s => ({ weights: [s.weight], scores: s.status === "valid"
          ? facts.items.map(a => s.scores[data.alternativeIds.indexOf(a.id)]) : facts.items.map(() => null) })) };
    } };
}
