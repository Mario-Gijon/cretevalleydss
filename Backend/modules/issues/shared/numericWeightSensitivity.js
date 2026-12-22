import axios from "axios";
import { createHash } from "node:crypto";
import { IssueStageResult } from "../../../models/IssueStageResults.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";
import { AppError, createBadRequestError, createConflictError } from "../../../utils/common/errors.js";
import { getIssueByIdOrThrow, assertUserCanAccessIssue } from "../shared/queries.js";

const stable = (v) => Array.isArray(v) ? v.map(stable) : v && typeof v === "object"
  ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable(v[k])])) : v;
const digest = (v) => createHash("sha256").update(JSON.stringify(stable(v))).digest("hex");
const same = (a, b) => a === undefined || b === undefined ? a === b : digest(a) === digest(b);
const sameRaw = (a, b) => a && b && same({ ...a, plots_graphic: a.plots_graphic ?? {} }, { ...b, plots_graphic: b.plots_graphic ?? {} });
const unit = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;
export function scoreWithinWaspasScale(evidence, weights, lambda, value) {
  if (!unit(lambda) || !Array.isArray(weights) || weights.length !== evidence.weights.length || !weights.every(unit)
    || !Number.isFinite(value)) return false;
  const active = weights.filter((w, j) => w > 0 && evidence.exactMatrix.some(row => row[j] !== evidence.exactMatrix[0][j]));
  const sum = active.reduce((a, b) => a + b, 0);
  const lo = active.length ? lambda * sum + (1 - lambda) : 1;
  const hi = active.length ? lambda * 2 * sum + (1 - lambda) * 2 ** sum : 1;
  return value >= lo - 3e-13 && value <= hi + 3e-13;
}
// Each model declares its own score scale. WASPAS retains the weights of
// varying columns, so its bounds depend on the sampled weights and lambda.
const scoreScales = {
  aras: () => (v) => unit(v),
  marcos: () => (v) => unit(v),
  edas: () => (v) => unit(v),
  waspas: (e, index, value) => {
    const rest = e.weights.reduce((a, b, j) => a + (j === index ? 0 : b), 0);
    const weights = value === e.weights[index] ? e.weights : e.weights.map((w, j) =>
      j === index ? value : (1 - value) * w / rest);
    return v => scoreWithinWaspasScale(e, weights, e.lambda, v);
  },
};
export function scoreWithinNumericScale(model, evidence, index, weight, score) {
  return Object.hasOwn(scoreScales, model) && scoreScales[model](evidence, index, weight)(score);
}
// Shared authenticated, read-only snapshot checks for numeric weight sensitivity.
export function createNumericWeightSensitivity({ model, validateEvidence }) {
  if (!Object.hasOwn(scoreScales, model)) throw new TypeError("Unsupported numeric sensitivity model");
  const upper = model.toUpperCase();
  const conflict = () => createConflictError(`The official ${upper} snapshot is unavailable or changed.`, { code: upper + "_BASE_STALE" });
  const unavailable = () => new AppError(`${upper} sensitivity is unavailable. Retry shortly.`, { statusCode: 503, code: upper + "_UNAVAILABLE" });

  function makeBase({ issue, stage, attempt }, { forSave = false } = {}) {
    const request = attempt?.request?.body, context = request?.context, params = request?.modelParameters;
    const raw = stage?.result?.rawOutput, standard = stage?.result?.standardResult, e = raw?.[model + "Ranking"];
    const applied = attempt?.application?.resultSnapshot;
    const alternatives = context?.alternatives, criteria = context?.criteria;
    if (issue?.apiModelKey !== model || issue?.evaluationStructureKey !== "alternativeCriteriaMatrix"
      || issue?.apiEndpoint?.path !== "/" + model || issue.active !== false || issue.currentStage !== "finished"
      || issue.isConsensus === true || issue.simulateConsensus === true || ![1, 2].includes(issue.inputContractVersion ?? 1)
      || context?.issue?.id !== String(issue._id) || (context?.issue?.inputContractVersion ?? 1) !== (issue.inputContractVersion ?? 1)
      || context?.structure?.key !== "alternativeCriteriaMatrix" || context?.structure?.stage !== "alternativeEvaluation"
      || attempt?.modelContext?.apiModelKey !== model || String(attempt?.modelContext?.modelId) !== String(issue.model)
      || attempt?.modelContext?.evaluationStructureKey !== "alternativeCriteriaMatrix"
      || attempt?.request?.method !== "POST" || attempt?.request?.apiEndpointPath !== "/" + model
      || stage?.result?.modelExecution?.apiModelKey !== model || stage?.result?.modelExecution?.structureKey !== "alternativeCriteriaMatrix"
      || String(applied?._id) !== String(stage?._id) || String(applied?.executionAttempt) !== String(attempt?._id)
      || !same(applied?.result?.rawOutput, raw)
      || !same(applied?.result?.standardResult?.rankedAlternatives, standard?.rankedAlternatives)
      || !same(applied?.result?.standardResult?.collectiveEvaluations, standard?.collectiveEvaluations)
      || !same(applied?.result?.standardResult?.plotsGraphic ?? {}, standard?.plotsGraphic ?? {})
      || (applied?.result?.standardResult?.consensusMeasure ?? null) !== (standard?.consensusMeasure ?? null)
      || !sameRaw(raw, attempt?.normalizedResult?.rawOutput)
      || !same(standard?.rankedAlternatives, attempt?.normalizedResult?.rankedAlternatives)
      || !same(standard?.collectiveEvaluations, attempt?.normalizedResult?.collectiveEvaluations)
      || !Array.isArray(alternatives) || !Array.isArray(criteria)
      || alternatives.length < (model === "waspas" ? 1 : 2) || criteria.length < (model === "waspas" ? 1 : 2) || alternatives.length > 64 || criteria.length > 32
      || (model !== "waspas" && !forSave && alternatives.length * criteria.length * 102 > 10000)
      || criteria.some((c) => !["numericContinuous", "numericDiscrete"].includes(c?.expressionDomain?.typeKey)
        && !(issue.inputContractVersion === 2 && c?.evaluationMode === "objective"
          && c.objectiveValues && alternatives.every((a) => Number.isFinite(c.objectiveValues[a.id]))))
      || !validateEvidence({ rawOutput: raw, rankedAlternatives: standard?.rankedAlternatives })
      || !same(e?.alternativeIds, alternatives.map((a) => a.id)) || !same(e?.criterionIds, criteria.map((c) => c.id))
      || !same(e?.directions, criteria.map((c) => ({ benefit: "max", max: "max", cost: "min", min: "min" })[c.type]))
      || !same(params, issue.modelParameters) || !same(e?.weights, criteria.map((c) => params?.weights?.[c.id]))
      || (model === "waspas" && e?.lambda !== (params?.lambda ?? 0.5))
      || (Object.hasOwn(context || {}, "weights") && !same(context.weights, params.weights))
      || Math.abs(e.weights.reduce((a, b) => a + b, 0) - 1) > (model === "marcos" ? 0.0015 : 1e-12)
      || alternatives.some((a) => !standard.rankedAlternatives.some((r) => r.alternativeId === a.id && r.name === a.name))
      || alternatives.some((a, i) => criteria.some((c, j) => standard?.collectiveEvaluations?.[a.id]?.[c.id] !== raw.collective_matrix[i][j])))
      throw conflict();
    return { evidence: e, token: { executionAttemptId: String(attempt._id),
      snapshotHash: digest([model + "-sensitivity-v1", String(issue._id), String(stage._id), String(attempt._id), request, raw]) } };
  }

  let active = 0;
  async function read({ issueId, userId, query }, {
    httpClient = axios, serviceBaseUrl = process.env.DECISION_MODELS_SERVICE_BASE_URL || "http://localhost:7000",
  } = {}) {
    if (!query || Object.keys(query).some((k) => !["criterionId", "executionAttemptId", "snapshotHash"].includes(k))
      || typeof query.criterionId !== "string" || !query.criterionId || query.criterionId.length > 128
      || typeof query.executionAttemptId !== "string" || !/^[a-f\d]{24}$/i.test(query.executionAttemptId)
      || (query.snapshotHash !== undefined && (typeof query.snapshotHash !== "string" || !/^[a-f\d]{64}$/.test(query.snapshotHash))))
      throw createBadRequestError(`An ${upper} attempt and criterion are required.`, { code: upper + "_INPUT_INVALID" });
    const issue = await getIssueByIdOrThrow(issueId);
    await assertUserCanAccessIssue({ issue, userId });
    if (issue.apiModelKey !== model || issue.active !== false || issue.currentStage !== "finished"
      || issue.isConsensus === true || issue.simulateConsensus === true) throw conflict();
    const stage = await IssueStageResult.findOne({ issue: issue._id, stage: "alternativeEvaluation", consensusPhase: issue.consensusPhase }).lean();
    if (!stage?.executionAttempt || String(stage.executionAttempt) !== query.executionAttemptId) throw conflict();
    const attempt = await IssueExecutionAttempt.findOne({ _id: stage.executionAttempt, issue: issue._id, scope: "issueStage",
      evaluationStage: "alternativeEvaluation", consensusPhase: issue.consensusPhase, status: "succeeded",
      "application.status": "applied", "application.entityType": "stageResult",
      "application.entityId": { $in: [stage._id, String(stage._id)] } }).lean();
    const base = makeBase({ issue, stage, attempt });
    if (query.snapshotHash && query.snapshotHash !== base.token.snapshotHash) throw conflict();
    const e = base.evidence, index = e.criterionIds.indexOf(query.criterionId);
    if (index < 0 || (model === "marcos" ? e.weights.length < 2 : !e.weights.some((w, i) => i !== index && w > 0)))
      throw createBadRequestError("This criterion cannot be redistributed.", { code: upper + "_INPUT_INVALID" });
    if (active >= 4) throw unavailable();
    active++;
    try {
      let response;
      try {
        response = await httpClient.post(`${serviceBaseUrl.replace(/\/+$/, "")}/${model}/weight-sensitivity`,
          { evidence: e, criterionId: query.criterionId }, { timeout: 60_000, maxRedirects: 0,
            maxBodyLength: 4 * 1024 * 1024, maxContentLength: 4 * 1024 * 1024 });
      } catch { throw unavailable(); }
      const data = response?.data?.data, n = e.alternativeIds.length;
      const values = [...new Set([...Array.from({ length: 101 }, (_, i) => i / 100), e.weights[index]])].sort((a, b) => a - b);
      if (response?.data?.success !== true || data?.version !== 1 || data.criterionId !== query.criterionId
        || !same(data.alternativeIds, e.alternativeIds) || !Array.isArray(data.samples) || data.samples.length !== values.length
        || data.samples.some((s, i) => s?.weight !== values[i] || (s.status === "undefined"
          ? model === "waspas" || s.scores !== null || s.ranks !== null
          : s.status !== "valid" || !Array.isArray(s.scores) || s.scores.length !== n
            || !s.scores.every((score) => scoreWithinNumericScale(model, e, index, s.weight, score))
            || !Array.isArray(s.ranks) || s.ranks.length !== n || !s.ranks.every((r) => Number.isInteger(r) && r >= 1 && r <= n))))
        throw unavailable();
      const official = data.samples.find((s) => s.weight === e.weights[index]);
      if (official?.status !== "valid" || !same(official.ranks, e.ranks) || !same(official.scores, stage.result.rawOutput.collective_scores))
        throw unavailable();
      return { ...data, base: base.token };
    } finally { active--; }
  }
  return { makeBase, read };
}
