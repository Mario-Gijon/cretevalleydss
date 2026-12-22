import axios from "axios";
import { performance } from "node:perf_hooks";
import { hasNumericWeightsLab, hasVikorWeightsLab, hasWaspasExperiments } from "../../decisionPlugins/experimentalLabCapability.js";
import { getIssueByIdOrThrow } from "../shared/queries.js";
import { loadOfficialLabBase, requestLabVariants } from "./experimentalLabService.js";
import { baseEntry } from "./labRepository.js";
import { buildTopsisSliderCurve } from "./topsisSliderCurve.js";
import { loadVikorBase } from "./vikorStrategyService.js";
import { resolveVikorWeightsStrategy } from "./vikorStrategyContract.js";
import { tryPreparePrivateWeightGrid } from "./privateWeightGrid.js";
import { hasPrivateWeightAdapter } from "./privateWeightModelRegistry.js";
import { claimSliderGrid, finishSliderGrid, SLIDER_GRID_LIMITS as L } from "./sliderGridRepository.js";

export function vikorCriterionWeights(weights, index, value) {
  if (!Number.isInteger(index) || index < 0 || index >= weights.length
    || !Number.isFinite(value) || value < 0 || value > 1
    || Math.abs(weights.reduce((a, b) => a + b, 0) - 1) > 1e-12) return null;
  if (value === weights[index]) return [...weights];
  const rest = weights.reduce((s, w, i) => s + (i === index ? 0 : w), 0);
  if (!rest) return value === 1 ? [...weights] : null;
  return weights.map((w, i) => i === index ? value : w / rest * (1 - value));
}

export function sliderGridPlan(base, model) {
  const n = base.alternativeIds.length, m = base.criterionIds.length;
  const weights = model === "vikor" ? base.evidence.base.weights : base.baseWeights;
  const indices = weights.map((_, i) => i).filter((i) => m > 1
    && weights.some((w, j) => i !== j && w > 0)
    && (model !== "vikor" || Math.abs(weights.reduce((a, b) => a + b, 0) - 1) <= 1e-12));
  const curves = indices.length + (model === "vikor" ? 1 : 0);
  const points = curves * L.pointsPerCurve;
  const work = n * m * points;
  if (n > L.alternatives || m > L.criteria || points > L.totalPoints
    || work > (model === "vikor" ? L.vikorWork : L.topsisWork)) return null;
  return { indices, points, work };
}

const checkSamples = (samples, variants, n) => Array.isArray(samples) && samples.length === variants.length
  && samples.every((s, i) => s.x === variants[i].x && Array.isArray(s.scores) && s.scores.length === n
    && s.scores.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)
    && Array.isArray(s.q) && s.q.length === n && s.q.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)
    && s.q.every((q, j) => Math.abs(s.scores[j] - (1 - q)) <= 1e-12)
    && Array.isArray(s.ranks) && s.ranks.length === n && s.ranks.every((r) => Number.isInteger(r) && r >= 1 && r <= n));

export async function buildVikorSliderGrids(base, plan, calculate) {
  const weights = base.evidence.base.weights, curves = { strategy: null, criteria: [] };
  const make = async (variants) => {
    const samples = await calculate(variants);
    if (!checkSamples(samples, variants, base.alternativeIds.length)) throw new Error("Invalid native grid.");
    return { samples: samples.map((s, i) => ({ ...s, weights: variants[i].weights })) };
  };
  curves.strategy = await make(Array.from({ length: 101 }, (_, i) => ({ x: i / 100, v: i / 100, weights })));
  for (const index of plan.indices) {
    const variants = Array.from({ length: 101 }, (_, i) => {
      const x = i / 100, raw = vikorCriterionWeights(weights, index, x);
      const effective = resolveVikorWeightsStrategy(base, { v: base.officialV, weights: raw }).weights;
      return { x, v: base.officialV, weights: effective };
    });
    curves.criteria.push({ criterionId: base.criterionIds[index], ...await make(variants) });
  }
  return curves;
}

// Called after the official result has been applied. Failures are recorded only
// in the derived collection and never invalidate the official result.
export async function tryPrepareSliderGrids({ issue, dependencies = {} }) {
  const model = issue.apiModelKey;
  if (hasPrivateWeightAdapter(model)) return tryPreparePrivateWeightGrid({ issue, dependencies });
  if (hasWaspasExperiments(issue.experimentalLabCapability)) {
    if (issue.enableExperimentalLab !== true) return;
    try {
      const { prepareWaspasGrid } = await import("./waspasExperiments.js");
      await prepareWaspasGrid(issue, dependencies);
    } catch { /* Derived experiments must not invalidate the official result. */ }
    return;
  }
  if (issue.enableExperimentalLab !== true || (model === "topsis"
    ? !hasNumericWeightsLab(issue.experimentalLabCapability)
    : model === "vikor" ? !hasVikorWeightsLab(issue.experimentalLabCapability) : true)) return;
  let base, claimed = false;
  const started = performance.now();
  try {
    issue = await getIssueByIdOrThrow(issue._id);
    if (issue.active !== false || issue.currentStage !== "finished" || issue.enableExperimentalLab !== true
      || issue.apiModelKey !== model || issue.isConsensus === true || issue.simulateConsensus === true) return;
    if (model === "topsis" ? !hasNumericWeightsLab(issue.experimentalLabCapability)
      : !hasVikorWeightsLab(issue.experimentalLabCapability)) return;
    base = model === "topsis" ? await loadOfficialLabBase(issue)
      : (await loadVikorBase({ issueId: issue._id, userId: issue.ownerId }, true)).base;
    claimed = await claimSliderGrid(base, model);
    if (!claimed) return;
    const plan = sliderGridPlan(base, model);
    if (!plan) {
      await finishSliderGrid(base, model, { status: "unavailable", reason: "work_limit", curves: null,
        metrics: { elapsedMs: Math.round(performance.now() - started), points: 0 } });
      return;
    }
    const remaining = () => {
      const ms = Math.min(L.requestMs, L.totalMs - (performance.now() - started));
      if (ms <= 0) throw new Error("Grid time limit.");
      return Math.ceil(ms);
    };
    let curves;
    if (model === "topsis") {
      curves = { criteria: [] };
      for (const index of plan.indices) {
        const curve = await buildTopsisSliderCurve(base, base.criterionIds[index], baseEntry(base),
          (variants) => requestLabVariants(base, variants, { ...dependencies, timeoutMs: remaining() }));
        curves.criteria.push(curve);
      }
    } else {
      const { httpClient = axios, serviceBaseUrl = process.env.DECISION_MODELS_SERVICE_BASE_URL || "http://localhost:7000" } = dependencies;
      curves = await buildVikorSliderGrids(base, plan, async (variants) => {
        const response = await httpClient.post(`${serviceBaseUrl.replace(/\/+$/, "")}/experimental-lab/vikor/slider-grid`,
          { evidence: base.evidence, variants }, { timeout: remaining(), maxRedirects: 0,
            maxBodyLength: 4 * 1024 * 1024, maxContentLength: 2 * 1024 * 1024 });
        if (response?.data?.success !== true || response.data.data?.version !== 1) throw new Error("Invalid grid.");
        return response.data.data.samples;
      });
    }
    await finishSliderGrid(base, model, { status: "ready", reason: null, curves,
      metrics: { elapsedMs: Math.round(performance.now() - started), points: plan.points, work: plan.work } });
  } catch {
    if (claimed) await finishSliderGrid(base, model, { status: "unavailable", reason: "calculation_failed",
      curves: null, metrics: { elapsedMs: Math.round(performance.now() - started) } }).catch(() => {});
  }
}
