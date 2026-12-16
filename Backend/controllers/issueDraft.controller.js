import { AppError, createForbiddenError, createUnauthorizedError } from "../utils/common/errors.js";
import { sendSuccess } from "../utils/common/responses.js";
import { findDefaultGisModel, generateIssueDraft } from "../modules/issueDrafts/generate.js";
import { parseDraftPatch, requireDraftVersion } from "../modules/issueDrafts/input.js";
import { activeDraft, changeDraft, getDraft, publicDraft, startDraft } from "../modules/issueDrafts/store.js";
import { isConfirmedGisUser } from "../modules/gisIntegration/sessionAccess.js";
import { reviewIssueDraftPreparation } from "../modules/issueDrafts/reviewPreparation.js";
import { resolveGisIssueSourcesOrThrow } from "../modules/gisIntegration/resolveGisIssueSources.js";
import { buildObjectiveCompatibilityPreview, summarizeObjectiveMatrix } from "../modules/gisIntegration/resolveObjectiveCriterionContract.js";
import { IssueModel } from "../models/IssueModels.js";
import { EVALUATION_STRUCTURE_REGISTRY } from "../modules/decisionPlugins/evaluations/evaluationStructureRegistry.js";
import { isValidObjectIdLike } from "../utils/common/mongoose.js";
import { createBadRequestError } from "../utils/common/errors.js";

export const ensureDraftAccount = async (req, _res, next) => {
  if (!await isConfirmedGisUser(req.uid)) {
    throw createUnauthorizedError("A current DSS account is required.");
  }
  return next();
};

function readForClient(draft, req) {
  const view = publicDraft(draft, req.sid);
  if (!view || !req.gisDraftSession) return view;
  const { wizard: _wizard, ...gisView } = view;
  return gisView;
}

export const getCurrentIssueDraft = async (req, res) =>
  sendSuccess(res, "Current issue draft.", readForClient(await activeDraft(req.uid), req));

export const openCurrentIssueDraft = async (req, res) => {
  const defaultWizard = req.gisDraftSession ? async () => {
    const model = await findDefaultGisModel();
    return model ? { draftVersion: 1, selectedModel: model } : {};
  } : undefined;
  return sendSuccess(res, "Issue draft available.", readForClient(await startDraft(req.uid, defaultWizard), req));
};

export const getIssueDraft = async (req, res) =>
  sendSuccess(res, "Issue draft.", readForClient(await getDraft(req.params.id, req.uid), req));

export const getIssueDraftObjectiveValues = async (req, res) => {
  if (req.gisDraftSession) throw createForbiddenError("Published objective values are available in DSS.");
  if (req.query?.contractVersion !== undefined && req.query.contractVersion !== "2") {
    throw createBadRequestError("Unsupported objective compatibility version.", { field: "contractVersion" });
  }
  const draft = await getDraft(req.params.id, req.uid);
  const wizard = draft.wizard ?? {};
  const normalizeCriteriaTree = (nodes) => (nodes ?? []).map((item) => ({
    id: item.id,
    name: item.name,
    gisSource: item.gisSource,
    children: normalizeCriteriaTree(item.children),
  }));
  const input = {
    normalizedAlternatives: (wizard.alternatives ?? []).map((item) => ({
      draftId: item.id,
      name: item.name,
      gisSource: item.gisSource,
    })),
    criteria: normalizeCriteriaTree(wizard.criteria),
  };
  const resolved = await resolveGisIssueSourcesOrThrow({ input, ownerUserId: req.uid });
  if (req.query?.contractVersion === "2") {
    const modelId = wizard.selectedModel?._id ?? wizard.selectedModel?.id;
    const model = isValidObjectIdLike(modelId) ? await IssueModel.findById(modelId).lean() : null;
    const structure = model && EVALUATION_STRUCTURE_REGISTRY[model.evaluationStructureKey];
    const criteria = buildObjectiveCompatibilityPreview({
      criteria: wizard.criteria, alternatives: input.normalizedAlternatives, resolved, model, structure,
    });
    return sendSuccess(res, "Verified objective compatibility.", {
      contractVersion: 2, draftVersion: draft.version, modelId: modelId ? String(modelId) : null,
      criteria, warnings: summarizeObjectiveMatrix(criteria),
    });
  }
  const criteria = (resolved?.criteria ?? []).map((criterion) => ({
    criterionId: criterion.draftId,
    name: criterion.sourceName,
    unit: criterion.unit,
    values: criterion.values.map((cell) => ({
      alternativeId: cell.draftId,
      value: Number.isFinite(cell.referenceValue) ? cell.referenceValue : Number.isFinite(cell.value) ? cell.value : null,
      status: cell.status,
      unit: cell.unit || criterion.unit,
      evaluationEligible: typeof cell.evaluationEligible === "boolean"
        ? cell.evaluationEligible && Number.isFinite(cell.evaluationValue ?? cell.value)
        : cell.status === "available" && Number.isFinite(cell.value),
      evaluationReason: cell.evaluationReason ?? null,
      publicationId: cell.publicationId ?? null,
      geometryId: cell.geometryId ?? null,
    })),
  }));
  return sendSuccess(res, "Verified GIS objective references.", { draftVersion: draft.version, criteria });
};

export const saveIssueDraft = async (req, res) => {
  const { version, fields } = parseDraftPatch(req.body);
  if (req.gisDraftSession && (fields.wizard || fields.submission)) {
    throw createForbiddenError("The wizard is edited in DSS.");
  }
  return sendSuccess(res, "Issue draft saved.", readForClient(await changeDraft(req.params.id, req.uid, version, fields), req));
};

export const generateGisIssueDraft = async (req, res) => {
  if (process.env.GIS_INTEGRATION_ENABLED !== "true") {
    throw new AppError("GIS transfer is not configured.", { statusCode: 503, code: "GIS_NOT_CONFIGURED" });
  }
  if (req.body?.preparationFingerprint !== undefined
    && (typeof req.body.preparationFingerprint !== "string" || !/^[a-f0-9]{64}$/.test(req.body.preparationFingerprint))) {
    throw new AppError("The preparation fingerprint is invalid.", { statusCode: 400, code: "GIS_PREPARATION_FINGERPRINT_INVALID" });
  }
  const version = requireDraftVersion(req.body?.version);
  const draft = await generateIssueDraft({
    id: req.params.id, owner: req.uid, version, mode: req.body?.mode,
    preparationFingerprint: req.body?.preparationFingerprint, sessionId: req.sid,
  });
  return sendSuccess(res, "GIS selection added to the Issue draft.", readForClient(draft, req));
};

export const reviewGisIssueDraftPreparation = async (req, res) => {
  if (Object.keys(req.body ?? {}).some((key) => key !== "version")) {
    throw new AppError("The preparation review request contains unsupported fields.", { statusCode: 400, code: "DRAFT_INPUT_INVALID" });
  }
  const version = requireDraftVersion(req.body?.version);
  const result = await reviewIssueDraftPreparation({
    id: req.params.id, owner: req.uid, version, sessionId: req.sid,
  });
  return sendSuccess(res, "Exact GIS preparation reviewed.", {
    draft: readForClient(result.draft, req),
    preview: result.preview,
  });
};

export const discardIssueDraft = async (req, res) => {
  const version = requireDraftVersion(req.body?.version);
  await changeDraft(req.params.id, req.uid, version, { state: "discarded", wizard: {}, gis: {}, submission: null });
  return sendSuccess(res, "Issue draft discarded.", null);
};
