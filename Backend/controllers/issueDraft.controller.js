import { AppError, createForbiddenError, createUnauthorizedError } from "../utils/common/errors.js";
import { sendSuccess } from "../utils/common/responses.js";
import { findDefaultGisModel, generateIssueDraft } from "../modules/issueDrafts/generate.js";
import { parseDraftPatch, requireDraftVersion } from "../modules/issueDrafts/input.js";
import { activeDraft, changeDraft, getDraft, publicDraft, startDraft } from "../modules/issueDrafts/store.js";
import { isConfirmedGisUser } from "../modules/gisIntegration/sessionAccess.js";
import { reviewIssueDraftPreparation } from "../modules/issueDrafts/reviewPreparation.js";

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
