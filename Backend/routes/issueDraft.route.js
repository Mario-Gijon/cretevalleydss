import { Router } from "express";
import { asyncHandler } from "../middlewares/asyncHandler.js";
import { requireGisAccessCookie } from "../middlewares/requireGisAccessCookie.js";
import { requireToken } from "../middlewares/requireToken.js";
import { User } from "../models/Users.js";
import { AppError, createForbiddenError, createUnauthorizedError } from "../utils/common/errors.js";
import { sendSuccess } from "../utils/common/responses.js";
import { findDefaultGisModel, generateIssueDraft } from "../modules/issueDrafts/generate.js";
import { parseDraftPatch, requireDraftVersion } from "../modules/issueDrafts/input.js";
import { activeDraft, changeDraft, getDraft, publicDraft, startDraft } from "../modules/issueDrafts/store.js";

const router = Router();

router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (req.get("authorization")) return requireToken(req, res, next);
  req.gisDraftSession = true;
  if (req.method !== "GET") {
    const origin = req.get("origin");
    const allowed = [process.env.ORIGIN_FRONT, process.env.GIS_FRONTEND_URL].filter(Boolean)
      .map((value) => { try { return new URL(value).origin; } catch { return null; } });
    if (!origin || !allowed.includes(origin)) return next(createForbiddenError("Draft request origin is not allowed."));
  }
  return requireGisAccessCookie(req, res, next);
});

router.use(asyncHandler(async (req, _res, next) => {
  if (!/^[a-f0-9]{24}$/i.test(String(req.uid)) || !await User.exists({ _id: req.uid, isDeleted: { $ne: true } })) {
    throw createUnauthorizedError("A current DSS account is required.");
  }
  return next();
}));

function readForClient(draft, req) {
  const view = publicDraft(draft);
  if (!view || !req.gisDraftSession) return view;
  const { wizard: _wizard, ...gisView } = view;
  return gisView;
}

router.get("/current", asyncHandler(async (req, res) =>
  sendSuccess(res, "Current issue draft.", readForClient(await activeDraft(req.uid), req))
));
router.post("/current", asyncHandler(async (req, res) => {
  const defaultWizard = req.gisDraftSession ? async () => {
    const model = await findDefaultGisModel();
    return model ? { draftVersion: 1, selectedModel: model } : {};
  } : undefined;
  return sendSuccess(res, "Issue draft available.", readForClient(await startDraft(req.uid, defaultWizard), req));
}));
router.get("/:id", asyncHandler(async (req, res) =>
  sendSuccess(res, "Issue draft.", readForClient(await getDraft(req.params.id, req.uid), req))
));
router.patch("/:id", asyncHandler(async (req, res) => {
  const { version, fields } = parseDraftPatch(req.body);
  if (req.gisDraftSession && (fields.wizard || fields.submission)) {
    throw createForbiddenError("The wizard is edited in DSS.");
  }
  return sendSuccess(res, "Issue draft saved.", readForClient(await changeDraft(req.params.id, req.uid, version, fields), req));
}));
router.post("/:id/generate", asyncHandler(async (req, res) => {
  if (process.env.GIS_INTEGRATION_ENABLED !== "true") {
    throw new AppError("GIS transfer is not configured.", { statusCode: 503, code: "GIS_NOT_CONFIGURED" });
  }
  const version = requireDraftVersion(req.body?.version);
  const draft = await generateIssueDraft({ id: req.params.id, owner: req.uid, version, mode: req.body?.mode });
  return sendSuccess(res, "GIS selection added to the Issue draft.", readForClient(draft, req));
}));
router.delete("/:id", asyncHandler(async (req, res) => {
  const version = requireDraftVersion(req.body?.version);
  await changeDraft(req.params.id, req.uid, version, { state: "discarded", wizard: {}, gis: {}, submission: null });
  return sendSuccess(res, "Issue draft discarded.", null);
}));

export default router;
