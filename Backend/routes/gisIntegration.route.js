import { Router } from "express";
import { requireToken } from "../middlewares/requireToken.js";
import {
  cancelGisHandoff, confirmGisHandoff, previewGisHandoff, startGisHandoff,
} from "../controllers/gisIntegration.controller.js";

const router = Router();
router.use(requireToken);
router.post("/start", startGisHandoff);
router.post("/preview", previewGisHandoff);
router.post("/confirm", confirmGisHandoff);
router.post("/cancel", cancelGisHandoff);

export default router;
