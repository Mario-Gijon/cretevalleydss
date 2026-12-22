import axios from "axios";
import { performance } from "node:perf_hooks";
import { AppError, createBadRequestError } from "../../../utils/common/errors.js";
import { getIssueByIdOrThrow } from "../shared/queries.js";
import { matchesNumericRequestMatrix } from "../shared/verifyNumericRequestMatrix.js";
import { assertBaseToken } from "./weightContract.js";
import { loadPrivateWeights, resolvePrivateWeights } from "./privateWeightsService.js";
import { hasPrivateWeightAdapter } from "./privateWeightModelRegistry.js";
import { claimPrivateGrid, finishPrivateGrid, readPrivateGrid, PRIVATE_GRID_LIMITS as L } from "./privateGridRepository.js";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const unavailable = () => new AppError("Exact weight samples are unavailable. Individual previews remain available.", {
  statusCode: 503, code: "LAB_CURVE_UNAVAILABLE",
});

export function privateGridPlan(model, base, indices = base.criterionIds.map((_, i) => i)) {
  if (!matchesNumericRequestMatrix(base.officialAttempt.request.body, base.evidence)) return null;
  const n = base.alternativeIds.length, m = base.criterionIds.length;
  if (n > L.alternatives || m > 32 || m < 2 || indices.length > L.criteria
    || n * m * 102 > L.curveCells || new Set(indices).size !== indices.length
    || indices.some(i => !Number.isInteger(i) || i < 0 || i >= m)) return null;
  const vectors = new Map(), curves = [];
  for (const index of indices) {
    const criterionId = base.criterionIds[index];
    const weights = [...new Set([...Array.from({ length: 101 }, (_, i) => i / 100), base.baseWeights[index]])]
      .sort((a, b) => a - b);
    const samples = weights.map(weight => {
      try {
        const vector = resolvePrivateWeights(model, base, { criterionId, weight });
        vectors.set(vector.hash, vector);
        return { weight, hash: vector.hash };
      } catch (error) {
        if (error.code !== "LAB_INPUT_INVALID") throw error;
        return { weight, status: "undefined", reason: "redistribution" };
      }
    });
    curves.push({ criterionId, samples });
  }
  const points = curves.reduce((sum, c) => sum + c.samples.length, 0);
  const work = n * m * vectors.size;
  if (points > L.points || work > L.cellWork) return null;
  return { curves, vectors: [...vectors.values()], points, work };
}

function validVariant(result, vector, n) {
  return result?.hash === vector.hash && (result.status === "undefined"
    ? Object.keys(result).length === 2
    : result.status === "valid" && Array.isArray(result.scores) && result.scores.length === n
      && result.scores.every(v => Number.isFinite(v) && v >= 0 && v <= 1)
      && Array.isArray(result.ranks) && result.ranks.length === n
      && result.ranks.every(v => Number.isInteger(v) && v >= 1 && v <= n)
      && Array.isArray(result.ranking) && result.ranking.length === n && new Set(result.ranking).size === n
      && result.ranking.every(v => Number.isInteger(v) && v >= 0 && v < n)
      && result.ranks[result.ranking[0]] === 1
      && typeof result.discriminates === "boolean");
}

// The native service receives the exact same effective vectors as signed previews.
export async function calculatePrivateGrid(model, base, plan, {
  httpClient = axios, serviceBaseUrl = process.env.DECISION_MODELS_SERVICE_BASE_URL || "http://localhost:7000",
} = {}) {
  const started = performance.now(), entries = [];
  for (let offset = 0; offset < plan.vectors.length; offset += L.batch) {
    const remaining = Math.min(L.requestMs, L.totalMs - (performance.now() - started));
    if (remaining <= 0) throw unavailable();
    const vectors = plan.vectors.slice(offset, offset + L.batch);
    let response;
    try {
      response = await httpClient.post(
        serviceBaseUrl.replace(/\/+$/, "") + "/experimental-lab/numeric-weights/grid-batch/" + model,
        { evidence: base.evidence, variants: vectors.map(v => ({ hash: v.hash, weights: base.evidence.criterionIds.map(id => v.weights[base.criterionIds.indexOf(id)]) })) },
        { timeout: Math.ceil(remaining), maxRedirects: 0, maxBodyLength: 4 * 1024 * 1024,
          maxContentLength: 2 * 1024 * 1024 });
    } catch { throw unavailable(); }
    const data = response?.data?.data;
    if (response?.data?.success !== true || data?.version !== 1 || !Array.isArray(data.variants)
      || data.variants.length !== vectors.length) throw unavailable();
    data.variants.forEach((result, i) => {
      const vector = vectors[i];
      if (!validVariant(result, vector, base.alternativeIds.length)) throw unavailable();
      if (vector.hash === base.vector.hash && (result.status !== "valid"
        || !same(result.scores, base.officialStage.result.rawOutput.collective_scores)
        || !same(result.ranks, base.evidence.ranks)
        || !same(result.ranking, base.officialStage.result.rawOutput.collective_ranking))) throw unavailable();
      entries.push(result.status === "undefined" ? { hash: vector.hash, status: "undefined" }
        : { ...result, weights: vector.weights });
    });
  }
  if (performance.now() - started > L.totalMs) throw unavailable();
  return { status: "ready", reason: null, curves: plan.curves, entries,
    metrics: { elapsedMs: Math.round(performance.now() - started), points: plan.points,
      uniqueVectors: entries.length, alternatives: base.alternativeIds.length, criteria: base.criterionIds.length,
      cellWork: plan.work, batches: Math.ceil(entries.length / L.batch) } };
}

function validStoredGrid(model, base, grid) {
  if (grid?.status !== "ready" || !Array.isArray(grid.entries)) return false;
  const plan = privateGridPlan(model, base);
  if (!plan || !same(grid.curves, plan.curves) || grid.entries.length !== plan.vectors.length) return false;
  const entries = new Map(grid.entries.map(e => [e?.hash, e]));
  if (entries.size !== plan.vectors.length) return false;
  const raw = base.officialStage.result.rawOutput;
  return plan.vectors.every(vector => {
    const entry = entries.get(vector.hash);
    if (!entry || !validVariant(entry, vector, base.alternativeIds.length)) return false;
    if (entry.status === "undefined") return vector.hash !== base.vector.hash;
    return same(entry.weights, vector.weights) && (vector.hash !== base.vector.hash
      || (same(entry.scores, raw.collective_scores) && same(entry.ranks, base.evidence.ranks)
        && same(entry.ranking, raw.collective_ranking)));
  });
}

let activePreparations = 0;

// Called after the official result is applied. No work occurs before explicit opt-in.
export async function tryPreparePrivateWeightGrid({ issue, dependencies = {} }) {
  if (issue?.enableExperimentalLab !== true || !hasPrivateWeightAdapter(issue.apiModelKey)) return;
  if (activePreparations >= L.concurrent) return;
  activePreparations++;
  const model = issue.apiModelKey;
  let base, claim;
  const started = performance.now();
  try {
    issue = await getIssueByIdOrThrow(issue._id);
    if (issue.enableExperimentalLab !== true || issue.active !== false || issue.currentStage !== "finished"
      || issue.apiModelKey !== model) return;
    base = await loadPrivateWeights(model, { issueId: issue._id, userId: issue.ownerId });
    claim = await claimPrivateGrid(base, model);
    if (!claim) return;
    const verifiedMatrix = matchesNumericRequestMatrix(base.officialAttempt.request.body, base.evidence);
    const plan = verifiedMatrix ? privateGridPlan(model, base) : null;
    if (!plan) {
      await finishPrivateGrid(base, model, claim, { status: "unavailable", reason: verifiedMatrix ? "work_limit" : "evidence_invalid",
        curves: null, entries: null, metrics: { elapsedMs: Math.round(performance.now() - started) } });
      return;
    }
    const result = await calculatePrivateGrid(model, base, plan, dependencies);
    const current = await loadPrivateWeights(model, { issueId: issue._id, userId: issue.ownerId });
    assertBaseToken(current.token, base.token);
    await finishPrivateGrid(current, model, claim, result);
  } catch {
    if (claim) await finishPrivateGrid(base, model, claim, { status: "unavailable", reason: "calculation_failed",
      curves: null, entries: null, metrics: { elapsedMs: Math.round(performance.now() - started) } }).catch(() => {});
  } finally { activePreparations--; }
}

export async function readPrivateWeightGrid(model, base) {
  const stored = await readPrivateGrid(base, model);
  if (stored?.status === "ready" && !validStoredGrid(model, base, stored))
    return { status: "unavailable", reason: "invalid_grid" };
  const retryDue = stored && ((stored.status === "building" && stored.leaseUntil && +stored.leaseUntil <= Date.now())
    || (stored.status === "unavailable" && stored.reason === "calculation_failed"
      && stored.retryAfter && +stored.retryAfter <= Date.now()));
  if (retryDue && stored.attempts < L.attempts)
    void tryPreparePrivateWeightGrid({ issue: base.issue }).catch(() => {});
  return { status: stored?.status ?? "on-demand", reason: stored?.reason ?? null,
    ...(stored?.metrics ? { metrics: stored.metrics } : {}) };
}

let activeFallbacks = 0;
export async function getPrivateWeightCurve(model, { issueId, userId, body, dependencies = {} }) {
  if (!body || Object.keys(body).length !== 2 || !Object.hasOwn(body, "base")
    || typeof body.criterionId !== "string") throw createBadRequestError("A base and criterion are required.");
  const base = await loadPrivateWeights(model, { issueId, userId });
  assertBaseToken(base.token, body.base);
  const index = base.criterionIds.indexOf(body.criterionId);
  if (index < 0) throw createBadRequestError("Unknown criterion.");
  const stored = await readPrivateGrid(base, model);
  let grid = validStoredGrid(model, base, stored) ? stored : null, source = "precomputed";
  if (!grid) {
    const verifiedMatrix = matchesNumericRequestMatrix(base.officialAttempt.request.body, base.evidence);
    const plan = verifiedMatrix ? privateGridPlan(model, base, [index]) : null;
    if (!plan) return { status: "unavailable", source: "on-demand",
      reason: verifiedMatrix ? "work_limit" : "evidence_invalid", base: base.token };
    if (activeFallbacks >= 2) throw new AppError("Weight samples are busy. Individual previews remain available.", {
      statusCode: 429, code: "LAB_BUSY" });
    activeFallbacks++;
    try { grid = await calculatePrivateGrid(model, base, plan, dependencies); source = "on-demand"; }
    catch { return { status: "unavailable", source: "on-demand", reason: "calculation_failed", base: base.token }; }
    finally { activeFallbacks--; }
    const current = await loadPrivateWeights(model, { issueId, userId });
    assertBaseToken(current.token, base.token);
  }
  const curve = grid.curves?.find(c => c.criterionId === body.criterionId);
  if (!curve || !Array.isArray(grid.entries)) throw unavailable();
  const hashes = new Set(curve.samples.map(s => s.hash).filter(Boolean));
  return { status: "ready", version: 1, source, base: base.token, criterionId: body.criterionId,
    alternativeIds: base.alternativeIds, samples: curve.samples, entries: grid.entries.filter(e => hashes.has(e.hash)) };
}

export function officialPrivateWeightEntry(base) {
  const raw = base.officialStage.result.rawOutput;
  return { hash: base.vector.hash, weights: [...base.baseWeights], scores: raw.collective_scores,
    ranking: raw.collective_ranking, ranks: base.evidence.ranks,
    discriminates: base.evidence.status !== "no-discrimination" };
}
