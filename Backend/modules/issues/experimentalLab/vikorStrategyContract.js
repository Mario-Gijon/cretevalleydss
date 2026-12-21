import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { isValidVikorRankingEvidence } from "../modelExecution/validateVikorRankingEvidence.js";
import { normalizeModelExecutionResult } from "../modelExecution/normalizeModelExecutionResult.js";
import { AppError, createBadRequestError } from "../../../utils/common/errors.js";

const record = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const keys = (v, names) => record(v) && Object.keys(v).length === names.length && names.every((k) => Object.hasOwn(v, k));
const stable = (v) => Array.isArray(v) ? v.map(stable) : record(v)
  ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable(v[k])])) : v;
export const vikorDigest = (v) => createHash("sha256").update(JSON.stringify(stable(v))).digest("hex");
const same = (a, b) => a === undefined || b === undefined ? a === b : vikorDigest(a) === vikorDigest(b);
const unit = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;
const ids = (v, max) => Array.isArray(v) && v.length > 0 && v.length <= max
  && v.every((id) => typeof id === "string" && id.length > 0 && id.length <= 128) && new Set(v).size === v.length;
const conflict = () => new AppError("The official VIKOR snapshot is unavailable or has changed.", {
  statusCode: 409, code: "LAB_BASE_UNAVAILABLE",
});
const invalidEvidence = () => new AppError("VIKOR strategy evidence could not be verified.", {
  statusCode: 503, code: "LAB_EVIDENCE_INVALID",
});
const officialFields = ["v", "weights_used", "flow_s", "flow_r", "flow_q", "solution",
  "collective_ranking", "collective_scores", "vikorRanking"];
const pickOfficial = (raw) => Object.fromEntries(officialFields.map((k) => [k, raw[k]]));

export function makeVikorBaseContract({ issue, stage, attempt }) {
  const request = attempt?.request?.body, context = request?.context, params = request?.modelParameters;
  const raw = stage?.result?.rawOutput, standard = stage?.result?.standardResult;
  const criteria = context?.criteria, alternatives = context?.alternatives;
  const criterionIds = Array.isArray(criteria) ? criteria.map((c) => c?.id) : null;
  const alternativeIds = Array.isArray(alternatives) ? alternatives.map((a) => a?.id) : null;
  const directions = Array.isArray(criteria) ? criteria.map((c) => ({ benefit: "max", max: "max", cost: "min", min: "min" })[c?.type]) : null;
  const weights = criterionIds?.map((id) => params?.weights?.[id]);
  const matrix = raw?.collective_matrix, n = alternativeIds?.length, m = criterionIds?.length;
  const applied = attempt?.application?.resultSnapshot;
  if (issue.apiModelKey !== "vikor" || issue.evaluationStructureKey !== "alternativeCriteriaMatrix"
    || ![1, 2].includes(issue.inputContractVersion ?? 1)
    || context?.issue?.id !== String(issue._id)
    || (context?.issue?.inputContractVersion ?? 1) !== (issue.inputContractVersion ?? 1)
    || context?.structure?.key !== "alternativeCriteriaMatrix" || context?.structure?.stage !== "alternativeEvaluation"
    || String(applied?._id) !== String(stage?._id) || String(applied?.executionAttempt) !== String(attempt?._id)
    || !same(applied?.result?.rawOutput, raw)
    || !same(applied?.result?.standardResult, standard)
    || !Array.isArray(criteria) || criteria.some((c) => !["numericContinuous", "numericDiscrete"].includes(c?.expressionDomain?.typeKey)
      || (context.issue?.inputContractVersion === 2 && c?.evaluationMode !== "expert"))
    || attempt.modelContext?.evaluationStructureKey !== "alternativeCriteriaMatrix"
    || !ids(criterionIds, 64) || !ids(alternativeIds, 256) || n < 2 || n * m > 16384
    || directions.some((d) => !d) || !unit(params?.v) || !same(params, issue.modelParameters)
    || !keys(params?.weights, criterionIds) || !weights.every(unit) || !weights.some((w) => w > 0)
    || Math.abs(weights.reduce((a, b) => a + b, 0) - 1) > .001 + Number.EPSILON
    || (Object.hasOwn(context, "weights") && !same(context.weights, params.weights))
    || !raw || raw.v !== params.v || !same(raw.weights_used, weights)
    || !Array.isArray(matrix) || matrix.length !== n
    || !matrix.every((row) => Array.isArray(row) && row.length === m && row.every(Number.isFinite))
    || !same(raw.matrix_used, matrix)
    || !same(raw, attempt.normalizedResult?.rawOutput)
    || !same(standard?.rankedAlternatives, attempt.normalizedResult?.rankedAlternatives)
    || !same(standard?.collectiveEvaluations, attempt.normalizedResult?.collectiveEvaluations)
    || !same(standard?.plotsGraphic, attempt.normalizedResult?.plotsGraphic)
    || !same(standard?.plotsGraphic, raw.plots_graphic)
    || standard?.consensusMeasure !== null || attempt.normalizedResult?.consensusMeasure !== null
    || !isValidVikorRankingEvidence({ rawOutput: raw, rankedAlternatives: standard?.rankedAlternatives })
    || !same(raw.vikorRanking.alternativeIds, alternativeIds)
    || alternatives.some((a) => !standard.rankedAlternatives.some((r) => r.alternativeId === a.id && r.name === a.name))
    || alternativeIds.some((id, i) => criterionIds.some((c, j) => standard.collectiveEvaluations?.[id]?.[c] !== matrix[i][j]))
    || !officialFields.every((k) => Object.hasOwn(raw, k))) throw conflict();
  const base = { alternativeIds, criterionIds, directions, weights, matrix };
  const evidence = { version: 1, base, official: pickOfficial(raw), source: request };
  const token = { version: 1, stageResultId: String(stage._id), executionAttemptId: String(attempt._id),
    modelId: String(issue.model), snapshotHash: vikorDigest([String(issue._id), String(issue.model), "vikor",
      issue.inputContractVersion ?? 1, String(stage._id), String(attempt._id), request, raw]) };
  return { token, evidence, issueId: String(issue._id), criterionIds, alternativeIds, officialV: params.v,
    officialStage: stage, officialAttempt: attempt };
}

export function resolveVikorStrategy(base, input) {
  if (!keys(input, ["v"]) || !unit(input.v)) throw createBadRequestError("A strategy coefficient between 0 and 1 is required.", { code: "LAB_INPUT_INVALID" });
  const v = input.v === 0 ? 0 : input.v;
  return { v, hash: vikorDigest(["vikorStrategyV1", base.token.snapshotHash, v]) };
}

// VIKOR weight experiments use the official criterion order. The correction
// is deterministic and idempotent, including when the vector is read back
// from a confirmed preview. The v-only contract above remains unchanged.
export function resolveVikorWeightsStrategy(base, input) {
  const invalid = () => { throw createBadRequestError("A strategy and a complete normalized weight vector are required.", { code: "LAB_INPUT_INVALID" }); };
  if (!keys(input, ["v", "weights"]) || !unit(input.v) || !Array.isArray(input.weights)
    || input.weights.length !== base.criterionIds.length || !input.weights.every(unit)) return invalid();
  const sum = input.weights.reduce((a, b) => a + b, 0);
  if (!sum || Math.abs(sum - 1) > 1e-12) return invalid();
  const weights = input.weights.map((w) => w === 0 ? 0 : w);
  if (Math.abs(sum - 1) > Number.EPSILON * 8) {
    const largest = weights.indexOf(Math.max(...weights));
    weights[largest] = 1 - weights.reduce((s, w, i) => s + (i === largest ? 0 : w), 0);
  }
  if (!weights.every(unit)) return invalid();
  const v = input.v === 0 ? 0 : input.v;
  return { v, weights, hash: vikorDigest(["vikorWeightsStrategyV2", base.token.snapshotHash, v,
    base.criterionIds.map((id, i) => [id, weights[i]])]) };
}

export function normalizeVikorWeightsResult(data, base, strategy) {
  // Reuse the native-result checks against the selected weights. The
  // persisted official evidence and token are never modified.
  return normalizeVikorStrategyResult(data, { ...base, evidence: { ...base.evidence,
    base: { ...base.evidence.base, weights: strategy.weights } } }, strategy);
}

export function normalizeVikorStrategyResult(data, base, strategy) {
  const raw = data?.rawOutput, b = base.evidence.base, n = b.alternativeIds.length;
  if (data?.version !== 1 || data.hash !== strategy.hash || !raw || raw.v !== strategy.v
    || !same(raw.weights_used, b.weights) || !same(raw.collective_matrix, b.matrix)
    || !same(raw.matrix_used, b.matrix) || !same(raw.vikorRanking?.alternativeIds, b.alternativeIds)) throw invalidEvidence();
  const flow = (v) => Array.isArray(v) && v.length === n && new Set(v.map((r) => r?.[0])).size === n
    && v.every((r) => Array.isArray(r) && r.length === 2 && Number.isInteger(r[0]) && r[0] >= 1 && r[0] <= n && Number.isFinite(r[1]));
  if (![raw.flow_s, raw.flow_r, raw.flow_q].every(flow) || !Array.isArray(raw.solution)
    || raw.solution.length > n || new Set(raw.solution.map((r) => r?.[0])).size !== raw.solution.length
    || raw.solution.some((r) => !Array.isArray(r) || r.length !== 2 || !Number.isInteger(r[0])
      || r[0] < 1 || r[0] > n || !Number.isFinite(r[1]) || r[1] < 0 || r[1] > 1)) throw invalidEvidence();
  const names = new Map(base.officialAttempt.request.body.context.alternatives.map((a) => [a.id, a.name]));
  const ranking = raw.collective_ranking, scores = raw.collective_scores, ranks = raw.vikorRanking?.ranks;
  if (!Array.isArray(ranking) || !Array.isArray(scores) || !Array.isArray(ranks)) throw invalidEvidence();
  const result = { rankedAlternatives: ranking.map((i) => ({ alternativeId: b.alternativeIds[i],
    name: names.get(b.alternativeIds[i]), score: scores[i], rank: ranks[i] })),
    collectiveEvaluations: base.officialStage.result.standardResult.collectiveEvaluations,
    plotsGraphic: base.officialStage.result.standardResult.plotsGraphic,
    consensusMeasure: base.officialStage.result.standardResult.consensusMeasure ?? null,
    rawOutput: { ...raw, plots_graphic: base.officialStage.result.rawOutput.plots_graphic ?? {} } };
  if (!isValidVikorRankingEvidence(result)) throw invalidEvidence();
  try { return normalizeModelExecutionResult({ result, options: { allowTies: true } }); }
  catch { throw invalidEvidence(); }
}

// A proof binds the server-calculated result to this user and exact snapshot.
// Its key is separated from access-token signing by the fixed domain prefix.
function signature(payload) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw invalidEvidence();
  return createHmac("sha256", secret).update("vikor-lab-preview-v1\0").update(payload).digest();
}
export function signVikorPreview({ base, strategy, userId, result, now = Date.now() }) {
  const payload = Buffer.from(JSON.stringify([String(userId), base.token.snapshotHash, strategy.hash,
    vikorDigest(result.rawOutput), now + 15 * 60_000])).toString("base64url");
  return `${payload}.${signature(payload).toString("base64url")}`;
}
export function verifyVikorPreview(token, { base, strategy, userId, now = Date.now() }) {
  const stale = () => { throw new AppError("The VIKOR preview has expired or changed. Calculate it again.", {
    statusCode: 409, code: "LAB_PREVIEW_STALE",
  }); };
  if (typeof token !== "string" || token.length > 1024 || !/^[\w-]+\.[\w-]+$/.test(token)) return stale();
  const [payload, mac] = token.split(".");
  const actual = Buffer.from(mac, "base64url"), expected = signature(payload);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)
    || actual.toString("base64url") !== mac) return stale();
  let decoded;
  try { decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); } catch { return stale(); }
  if (!Array.isArray(decoded) || decoded.length !== 5 || decoded[0] !== String(userId)
    || decoded[1] !== base.token.snapshotHash || decoded[2] !== strategy.hash
    || !/^[a-f\d]{64}$/.test(decoded[3]) || !Number.isFinite(decoded[4]) || decoded[4] <= now) return stale();
  return decoded[3];
}
