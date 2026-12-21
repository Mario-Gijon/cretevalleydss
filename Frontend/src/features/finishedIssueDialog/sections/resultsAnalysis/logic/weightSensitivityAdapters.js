import { experimentalLabClient, vikorStrategyClient } from "../../../../../services/experimentalLab.service.js";
import { readNumericSensitivity } from "../../../../../services/numericSensitivity.service.js";
import { readTopsisCurve } from "../../experimentalLab/topsisSliderPreview.js";
import { validNumericSamples } from "../components/NumericWeightSensitivity.jsx";
import { waspasChartMax } from "./numericScoreScales.js";
import { supportsVikorWeightView } from "./vikorLabExecution.js";

const tokenValid = t => t?.version === 1 && ["stageResultId", "executionAttemptId", "modelId"].every(k => typeof t[k] === "string" && t[k])
  && /^[a-f\d]{64}$/.test(t.snapshotHash || "");
const tokenEqual = (a,b) => ["version","stageResultId","executionAttemptId","modelId","snapshotHash"].every(k => a?.[k] === b?.[k]);
const unit = v => Number.isFinite(v) && v >= 0 && v <= 1;
const criteriaFor = facts => Array.isArray(facts?.criteria) && facts.criteria.every(c => typeof c?.id === "string" && typeof c.name === "string" && unit(c.weight))
  && new Set(facts.criteria.map(c => c.id)).size === facts.criteria.length
  && Math.abs(facts.criteria.reduce((s,c) => s+c.weight, 0)-1) <= 1e-12
  ? facts.criteria.filter(c => facts.criteria.some(o => o.id !== c.id && o.weight > 0)) : [];

export function topsisWeightAdapter(context, contract) {
  const allCriteria = contract.criterionIds.map((id,i) => ({ id, name: contract.criteria[i], weight: contract.base.weights[i] }));
  const criteria = allCriteria.filter(c => allCriteria.some(other => other.id !== c.id && other.weight > 0));
  const alternatives = contract.alternativeIds.map((id,i) => ({ id, name: contract.alternatives[i] }));
  return { criteria, alternatives, colorIds: contract.colorIds,
    spec: { metricName: "relative closeness (C)", metricLabel: "Relative closeness (C)", preference: "higher",
      info: "Other weights retain their relative proportions. Higher C is closer to the best reference. Tooltips show exact samples. Connecting lines do not establish intermediate values or crossing points." },
    async read(criterion, token, signal) {
      if (token && !tokenEqual(token, contract.token)) return { status: "stale" };
      const response = await experimentalLabClient.sliderCurve(context.issueId, contract.token, criterion.id, signal);
      if (response?.status === 409) return { status: "stale" };
      const grid = response?.success && readTopsisCurve(response.data, contract, contract.criterionIds.indexOf(criterion.id));
      if (!grid) return null;
      const entries = [...grid].map(([weight,e]) => ({ weights: [weight], scores: e.scores }));
      if (!entries.some(e => e.weights[0] === criterion.weight))
        entries.push({ weights: [criterion.weight], scores: contract.base.scores });
      entries.sort((a,b) => a.weights[0]-b.weights[0]);
      return { token: contract.token, partial: grid.size !== 101, entries };
    } };
}

export function numericWeightAdapter(issueId, facts, model, colorIds) {
  const criteria = criteriaFor(facts);
  return { criteria, alternatives: facts.items, colorIds,
    spec: { metricName: "WASPAS score", metricLabel: "WASPAS score", preference: "higher", max: waspasChartMax(facts),
      info: "Other weights retain their relative proportions. The recorded lambda stays fixed. Tooltips show exact samples; connecting lines do not establish intermediate values." },
    async read(criterion, token, signal) {
      const response = await readNumericSensitivity(model, issueId, { criterionId: criterion.id,
        executionAttemptId: facts.attemptId, snapshotHash: token?.snapshotHash }, signal);
      if (response?.status === 409) return { status: "stale" };
      const data = response?.data;
      if (!response?.success || !validNumericSamples(data, criterion, facts, model)) return null;
      return { token: data.base, entries: data.samples.map(s => ({ weights: [s.weight], scores: s.status === "valid"
        ? facts.items.map(a => s.scores[data.alternativeIds.indexOf(a.id)]) : facts.items.map(() => null) })),
        partial: data.samples.some(s => s.status !== "valid") };
    } };
}

export function vikorWeightAdapter(payload, facts, colorIds) {
  const criteria = supportsVikorWeightView(payload, facts) ? criteriaFor(facts) : [];
  const lab = payload.issue.experimentalLabCapability;
  const cacheVariant = payload.issue.enableExperimentalLab === true && lab?.version === 1
    && lab?.contract === "vikorNumericWeightsV1" ? "grid-eligible" : "transient";
  return { criteria, alternatives: facts.items, colorIds, cacheVariant,
    spec: { metricName: "Q", metricLabel: "VIKOR index (Q)", chartLabel: "VIKOR index (Q) by criterion weight", preference: "lower",
      info: "The recorded strategy coefficient v stays fixed. S and R are recalculated for each redistributed weight. Tooltips show exact samples; connecting lines do not establish intermediate values." },
    async read(criterion, token, signal) {
      const response = await vikorStrategyClient.weightSensitivity(payload.issue.id, { criterionId: criterion.id,
        executionAttemptId: facts.attemptId, snapshotHash: token?.snapshotHash }, signal);
      if (response?.status === 409) return { status: "stale" };
      const data = response?.data, ids = data?.alternativeIds;
      const steps = data?.source === "precomputed" ? 100 : 10;
      const values = [...new Set([...Array.from({length: steps+1}, (_,i) => i/steps), criterion.weight])].sort((a,b) => a-b);
      if (!response?.success || data?.version !== 1 || data.v !== facts.v || data.criterionId !== criterion.id
        || !tokenValid(data.base) || data.base.executionAttemptId !== facts.attemptId || (token && !tokenEqual(token,data.base))
        || !Array.isArray(ids) || new Set(ids).size !== facts.items.length || !facts.items.every(a => ids.includes(a.id))
        || !Array.isArray(data.samples) || data.samples.length !== values.length
        || data.samples.some((s,i) => s.weight !== values[i] || !Array.isArray(s.scores) || s.scores.length !== ids.length
          || !s.scores.every(unit) || !Array.isArray(s.ranks) || s.ranks.length !== ids.length
          || s.ranks.some(r => !Number.isInteger(r) || r < 1 || r > ids.length))
        || !facts.items.every(a => data.samples.find(s => s.weight === criterion.weight)?.scores[ids.indexOf(a.id)] === a.q)) return null;
      return { token: data.base, entries: data.samples.map(s => ({ weights: [s.weight], scores: facts.items.map(a => s.scores[ids.indexOf(a.id)]) })) };
    } };
}
