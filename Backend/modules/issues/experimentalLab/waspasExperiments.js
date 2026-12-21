import axios from "axios";
import { createHash } from "node:crypto";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { AppError, createConflictError, createBadRequestError, createForbiddenError } from "../../../utils/common/errors.js";
import { hasWaspasExperiments } from "../../decisionPlugins/experimentalLabCapability.js";
import { getIssueByIdOrThrow, assertUserCanAccessIssue } from "../shared/queries.js";
import { makeWaspasSensitivityBase } from "../waspas/waspasSensitivity.js";
import { makeVector, resolveLabVector, assertBaseToken } from "./weightContract.js";
import { claimSliderGrid, finishSliderGrid, readSliderGrid } from "./sliderGridRepository.js";
import { signWaspasPreview, verifyWaspasPreview, signWaspasConfirmation, waspasOutcomeHash } from "./waspasPreviewContract.js";
import { scoreWithinWaspasScale } from "../shared/numericWeightSensitivity.js";

const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const conflict = () => createConflictError("The WASPAS execution changed.", { code: "LAB_BASE_STALE" });
const unavailable = () => new AppError("WASPAS experiment is unavailable.", { statusCode: 503, code: "LAB_UNAVAILABLE" });
const unit = x => Number.isFinite(x) && x >= 0 && x <= 1;
let activeRequests = 0;

export async function loadWaspasExperiment({ issueId, userId, ownerOnly = false }) {
  const issue = await getIssueByIdOrThrow(issueId);
  await assertUserCanAccessIssue({ issue, userId });
  if (ownerOnly && String(issue.ownerId) !== String(userId)) {
    throw createForbiddenError("Only the owner can save a WASPAS scenario.");
  }
  if (!issue.enableExperimentalLab || !hasWaspasExperiments(issue.experimentalLabCapability)
    || issue.apiModelKey !== "waspas" || issue.active !== false || issue.currentStage !== "finished") throw conflict();
  const stage = await IssueStageResult.findOne({ issue: issue._id, stage: "alternativeEvaluation",
    consensusPhase: issue.consensusPhase }).lean();
  const attempt = stage?.executionAttempt && await IssueExecutionAttempt.findOne({
    _id: stage.executionAttempt, issue: issue._id, scope: "issueStage", evaluationStage: "alternativeEvaluation",
    consensusPhase: issue.consensusPhase, status: "succeeded", "application.status": "applied",
    "application.entityType": "stageResult", "application.entityId": { $in: [stage._id, String(stage._id)] },
  }).lean();
  let verified;
  try { verified = makeWaspasSensitivityBase({ issue, stage, attempt }); } catch { throw conflict(); }
  // The recorded expert weights are normalized by the model before aggregation.
  // Bind them to the frozen request as well as to the applied result.
  const evaluations = attempt.request.body.evaluations ?? [];
  if (!Array.isArray(evaluations)) throw conflict();
  const weights = evaluations.length ? evaluations.map(e => e?.weight) : [1];
  const total = weights.reduce((sum, w) => sum + w, 0);
  const recorded = stage.result.rawOutput.expert_weights_used;
  if (!weights.every(unit) || total <= 0 || Math.abs(total - 1) > .0015
    || !Array.isArray(recorded) || recorded.length !== weights.length
    || recorded.some((w, i) => !unit(w) || Math.abs(w - weights[i] / total) > 1e-12)) throw conflict();
  const e = verified.evidence, criterionIds = [...e.criterionIds].sort();
  const baseWeights = criterionIds.map(id => e.weights[e.criterionIds.indexOf(id)]);
  const token = { version: 1, stageResultId: String(stage._id), executionAttemptId: String(attempt._id),
    modelId: String(issue.model), snapshotHash: verified.token.snapshotHash };
  return { issueId: String(issue._id), issue, officialStage: stage, officialAttempt: attempt, token, evidence: e, criterionIds, baseWeights,
    vector: makeVector(criterionIds, baseWeights, true), alternativeIds: e.alternativeIds };
}

export function resolveWaspasExperiment(base, input) {
  if (!input || Object.keys(input).length !== 2 || !Object.hasOwn(input, "weights") || !unit(input.lambda))
    throw createBadRequestError("A balance and weights are required.");
  const vector = resolveLabVector(base, input.weights);
  const weights = base.evidence.criterionIds.map(id => vector.weights[base.criterionIds.indexOf(id)]);
  // Compare the submitted values with the recorded vector. A normalized
  // historical vector can have the same canonical hash and a different score.
  const official = Object.hasOwn(input.weights, "criterionId")
    ? base.baseWeights[base.criterionIds.indexOf(input.weights.criterionId)] === input.weights.weight
    : input.weights.weights.every(({ criterionId, weight }) => base.baseWeights[base.criterionIds.indexOf(criterionId)] === weight);
  const effective = official ? base.evidence.weights : weights;
  return { hash: hash([base.token, effective, input.lambda]), weights: effective, lambda: input.lambda };
}

export async function calculateWaspasExperiments(base, variants, {
  httpClient = axios, serviceBaseUrl = process.env.DECISION_MODELS_SERVICE_BASE_URL || "http://localhost:7000", timeoutMs = 20000,
} = {}) {
  if (!Array.isArray(variants) || !variants.length || variants.length > 64 || activeRequests >= 4) throw unavailable();
  activeRequests++;
  let response;
  try {
    response = await httpClient.post(serviceBaseUrl.replace(/\/+$/, "") + "/experimental-lab/waspas/variants",
      { evidence: base.evidence, variants }, { timeout: Math.min(20000, Math.max(1, timeoutMs)), maxRedirects: 0,
        maxBodyLength: 4 * 1024 * 1024, maxContentLength: 4 * 1024 * 1024 });
  } catch { throw unavailable(); } finally { activeRequests--; }
  const results = response?.data?.data?.variants, n = base.alternativeIds.length;
  if (response?.data?.success !== true || response.data.data.version !== 1 || !Array.isArray(results)
    || results.length !== variants.length || results.some((r, i) => r?.hash !== variants[i].hash
      || !Array.isArray(r.scores) || r.scores.length !== n || !r.scores.every(v => scoreWithinWaspasScale(base.evidence, variants[i].weights, variants[i].lambda, v))
      || !Array.isArray(r.ranks) || r.ranks.length !== n || !r.ranks.every(v => Number.isInteger(v) && v >= 1 && v <= n)
      || !Array.isArray(r.ranking) || r.ranking.length !== n || new Set(r.ranking).size !== n
      || !r.ranking.every(v => Number.isInteger(v) && v >= 0 && v < n)
      || r.status !== (r.ranks.every(v => v === 1) ? "no-discrimination" : r.ranks.filter(v => v === 1).length > 1 ? "shared-lead" : "ranked")
      || r.ranking.some((index, k) => {
        const previous = r.ranking[k - 1];
        return k === 0 ? r.ranks[index] !== 1 : r.scores[index] > r.scores[previous] + 3e-13
          || ![r.ranks[previous], k + 1].includes(r.ranks[index]);
      }) || (JSON.stringify(variants[i].weights) === JSON.stringify(base.evidence.weights)
        && variants[i].lambda === base.evidence.lambda && (JSON.stringify(r.scores) !== JSON.stringify(base.evidence.scoreDecimals.map(Number))
          || JSON.stringify(r.ranks) !== JSON.stringify(base.evidence.ranks) || r.status !== base.evidence.status)))) throw unavailable();
  return results;
}

export function waspasGridPlan(base) {
  if (base.criterionIds.length > 8 || base.alternativeIds.length > 64) return null;
  const variants = new Map(), weights = base.criterionIds.map((criterionId, i) => ({ criterionId, weight: base.baseWeights[i] }));
  const add = input => { const v = resolveWaspasExperiment(base, input);
    if (!variants.has(v.hash)) variants.set(v.hash, { ...v, inputs: [] });
    variants.get(v.hash).inputs.push(input); };
  for (let i = 0; i <= 100; i++) {
    add({ lambda: i / 100, weights: { weights } });
    for (const criterionId of base.criterionIds) {
      if (base.criterionIds.some((id, j) => id !== criterionId && base.baseWeights[j] > 0)) {
        add({ lambda: i / 100, weights: { criterionId, weight: base.baseWeights[base.criterionIds.indexOf(criterionId)] } });
      }
    }
    for (const criterionId of base.criterionIds) {
      if (!base.criterionIds.some((id, j) => id !== criterionId && base.baseWeights[j] > 0)) continue;
      add({ lambda: base.evidence.lambda, weights: { criterionId, weight: i / 100 } });
    }
  }
  const rows = [...variants.values()];
  if (rows.length > 909 || rows.length * base.criterionIds.length * base.alternativeIds.length > 500000) return null;
  return rows;
}

export async function prepareWaspasGrid(issue, dependencies) {
  if (!issue.enableExperimentalLab || !hasWaspasExperiments(issue.experimentalLabCapability)) return;
  const base = await loadWaspasExperiment({ issueId: issue._id, userId: issue.ownerId });
  if (!await claimSliderGrid(base, "waspas")) return;
  const start = Date.now(), variants = waspasGridPlan(base);
  try {
    if (!variants) throw new Error("work_limit");
    const results = [];
    for (let i = 0; i < variants.length; i += 64) {
      if (Date.now() - start > 20000) throw new Error("time_limit");
      const batch = variants.slice(i, i + 64);
      const rows = await calculateWaspasExperiments(base, batch.map(({ hash, weights, lambda }) => ({ hash, weights, lambda })),
        { ...dependencies, timeoutMs: 20000 - (Date.now() - start) });
      results.push(...rows.map((row, j) => ({ ...row, inputs: batch[j].inputs })));
    }
    await finishSliderGrid(base, "waspas", { status: "ready", reason: null,
      curves: { version: 1, variants: results }, metrics: { points: results.length, elapsedMs: Date.now() - start } });
  } catch {
    await finishSliderGrid(base, "waspas", { status: "unavailable", reason: "calculation_unavailable", curves: null,
      metrics: { points: 0, elapsedMs: Date.now() - start } });
  }
}

export async function readWaspasExperiments(args) {
  const base = await loadWaspasExperiment(args);
  const grid = await readSliderGrid(base, "waspas");
  return { base: base.token, criterionIds: base.criterionIds, weights: base.baseWeights,
    alternativeIds: base.alternativeIds, lambda: base.evidence.lambda,
    grid: grid ? { status: grid.status, metrics: grid.metrics, curves: grid.curves } : { status: "legacy" } };
}

export async function previewWaspasExperiment({ body, confirm = false, ...args }) {
  const base = await loadWaspasExperiment(args);
  if (!body || Object.keys(body).length !== (confirm ? 4 : 2) || !body.base || !body.input
    || typeof body.base !== "object" || Object.keys(body.base).length !== 5) throw conflict();
  assertBaseToken(base.token, body.base);
  const variant = resolveWaspasExperiment(base, body.input);
  if (confirm && body.hash !== variant.hash) throw conflict();
  const expected = confirm ? verifyWaspasPreview(body.previewToken, { base, variant, userId: args.userId }) : null;
  const [{ scores, ranks, ranking, status }] = await calculateWaspasExperiments(base,
    [{ hash: variant.hash, weights: variant.weights, lambda: variant.lambda }], args.dependencies);
  const outcome = { scores, ranks, ranking, status };
  if (confirm && waspasOutcomeHash(outcome) !== expected) throw conflict();
  const previewToken = confirm ? body.previewToken : signWaspasPreview({ base, variant, userId: args.userId, outcome });
  const confirmationToken = confirm ? signWaspasConfirmation({ base, variant, userId: args.userId, outcome }) : undefined;
  return { base: base.token, ...variant, ...outcome, previewToken, ...(confirmationToken ? { confirmationToken } : {}), confirmed: confirm };
}
