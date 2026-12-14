import { Router } from "express";
import { asyncHandler } from "../middlewares/asyncHandler.js";
import { requireIssueDraftSession } from "../middlewares/requireIssueDraftSession.js";
import {
  discardIssueDraft, ensureDraftAccount, generateGisIssueDraft, getCurrentIssueDraft,
  getIssueDraft, openCurrentIssueDraft, saveIssueDraft,
  reviewGisIssueDraftPreparation, getIssueDraftObjectiveValues,
} from "../controllers/issueDraft.controller.js";

const router = Router();
router.use(requireIssueDraftSession, asyncHandler(ensureDraftAccount));
router.get("/current", asyncHandler(getCurrentIssueDraft));
router.post("/current", asyncHandler(openCurrentIssueDraft));
router.get("/:id/objective-values", asyncHandler(getIssueDraftObjectiveValues));
router.get("/:id", asyncHandler(getIssueDraft));
router.patch("/:id", asyncHandler(saveIssueDraft));
router.post("/:id/preparation/review", asyncHandler(reviewGisIssueDraftPreparation));
router.post("/:id/generate", asyncHandler(generateGisIssueDraft));
router.delete("/:id", asyncHandler(discardIssueDraft));

export default router;
