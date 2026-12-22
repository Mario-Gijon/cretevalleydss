import { readEdasSensitivity } from "../../../../../services/edasSensitivity.service.js";
import { validNumericSamples } from "../components/NumericWeightSensitivity.jsx";

const unit = value => Number.isFinite(value) && value >= 0 && value <= 1;

export function supportsEdasWeightView(payload, facts) {
  const { items, criteria } = facts ?? {};
  return Boolean(payload?.issue?.id && facts?.available && typeof facts.attemptId === "string" && facts.attemptId
    && Array.isArray(items) && items.length >= 2 && items.length <= 64
    && items.every(a => typeof a?.id === "string" && a.id && typeof a.name === "string"
      && unit(a.score) && Number.isInteger(a.rank) && a.rank >= 1 && a.rank <= items.length)
    && new Set(items.map(a => a.id)).size === items.length
    && Array.isArray(criteria) && criteria.length >= 2 && criteria.length <= 32
    && items.length * criteria.length * 102 <= 10000
    && criteria.every(c => typeof c?.id === "string" && c.id && typeof c.name === "string" && unit(c.weight))
    && new Set(criteria.map(c => c.id)).size === criteria.length
    && Math.abs(criteria.reduce((sum, c) => sum + c.weight, 0) - 1) <= 1e-12
    && criteria.filter(c => c.weight > 0).length >= 1);
}

export function edasWeightAdapter(payload, facts, colorIds) {
  const criteria = supportsEdasWeightView(payload, facts)
    ? facts.criteria.filter(c => facts.criteria.some(other => other.id !== c.id && other.weight > 0)) : [];
  return { criteria, alternatives: facts?.items ?? [], colorIds,
    spec: { metricName: "EDAS appraisal", metricLabel: "EDAS appraisal", preference: "higher", min: 0, max: 1,
      info: "Other weights retain their relative proportions. The appraisal scales favorable and unfavorable totals separately. Samples requiring a nonpositive average for an informative criterion are undefined. Tooltips show exact samples; connecting lines do not establish intermediate values." },
    async read(criterion, token, signal) {
      const response = await readEdasSensitivity(payload.issue.id, { criterionId: criterion.id,
        executionAttemptId: facts.attemptId, snapshotHash: token?.snapshotHash }, signal);
      if (response?.status === 409) return { status: "stale" };
      const data = response?.data;
      if (!response?.success || !validNumericSamples(data, criterion, facts, "edas")) return null;
      const grid = [...new Set([...Array.from({ length: 101 }, (_, i) => i / 100), criterion.weight])].sort((a, b) => a - b);
      if (data.samples.length !== grid.length || data.samples.some((s, i) => s.weight !== grid[i])) return null;
      return { token: data.base, partial: data.samples.some(s => s.status === "undefined"),
        entries: data.samples.map(s => ({ weights: [s.weight], scores: s.status === "valid"
          ? facts.items.map(a => s.scores[data.alternativeIds.indexOf(a.id)]) : facts.items.map(() => null) })) };
    } };
}
