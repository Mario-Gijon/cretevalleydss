import { Router } from "express";

import { asyncHandler } from "../middlewares/asyncHandler.js";

import {
  createIssue,
  modelsInfo,
  getAllUsers,
  getAllActiveIssues,
  removeIssue,
  getNotifications,
  markAllNotificationsAsRead,
  changeInvitationStatus,
  removeNotificationById,
  getAllFinishedIssues,
  getFinishedIssueInfo,
  getFinishedIssueGlobalAnalysis,
  reloadFinishedIssueResultsAnalysis,
  removeFinishedIssue,
  editExperts,
  leaveIssue,
  saveIssueEvaluationByStage,
  getIssueEvaluationByStage,
  submitIssueEvaluationByStage,
  computeEvaluationStage,
  createExpressionDomain,
  getExpressionsDomain,
  removeExpressionDomain,
  updateExpressionDomain,
  createIssueScenario,
  getIssueScenarios,
  getScenarioById,
  removeScenario,
} from "../controllers/issue.controller.js";

import { requireToken } from "../middlewares/requireToken.js";
import { getExperimentalLab, runExperimentalLab, previewExperimentalLab, getCriterionSensitivity, getTopsisSliderCurve } from "../modules/issues/experimentalLab/experimentalLabService.js";
import { sendSuccess } from "../utils/common/responses.js";
import { readVikorStrategyLab, previewVikorStrategy, readVikorWeightSensitivity, readVikorWeightsLab, previewVikorWeights } from "../modules/issues/experimentalLab/vikorStrategyService.js";
import { readWaspasWeightSensitivity } from "../modules/issues/waspas/waspasSensitivity.js";
import { readWaspasExperiments, previewWaspasExperiment } from "../modules/issues/experimentalLab/waspasExperiments.js";
import { readMarcosWeightSensitivity } from "../modules/issues/marcos/marcosSensitivity.js";
import { readArasWeightSensitivity } from "../modules/issues/aras/arasSensitivity.js";
import { readEdasWeightSensitivity } from "../modules/issues/edas/edasSensitivity.js";
import { createVikorLabIssueScenario } from "../modules/issues/scenarios/createLabIssueScenario.js";
import { createWaspasLabScenario } from "../modules/issues/scenarios/createWaspasLabScenario.js";

const router = Router();

router.use(requireToken);

router.get("/models", asyncHandler(modelsInfo));

router.get("/users", asyncHandler(getAllUsers));

router
  .route("/expression-domains")
  .get(asyncHandler(getExpressionsDomain))
  .post(asyncHandler(createExpressionDomain));

router
  .route("/expression-domains/:id")
  .patch(asyncHandler(updateExpressionDomain))
  .delete(asyncHandler(removeExpressionDomain));

router.post("/", asyncHandler(createIssue));

router.get("/active", asyncHandler(getAllActiveIssues));

router.get("/finished", asyncHandler(getAllFinishedIssues));

router
  .route("/finished/:id")
  .get(asyncHandler(getFinishedIssueInfo))
  .delete(asyncHandler(removeFinishedIssue));

router.get("/finished/:id/global-analysis", asyncHandler(getFinishedIssueGlobalAnalysis));
router.post("/finished/:id/results-analysis/reload", asyncHandler(reloadFinishedIssueResultsAnalysis));
router.get("/finished/:id/waspas/weight-sensitivity", asyncHandler(async (req, res) =>
  sendSuccess(res, "WASPAS weight sensitivity fetched", await readWaspasWeightSensitivity({
    issueId: req.params.id, userId: req.uid, query: req.query,
  }))));
router.get("/finished/:id/marcos/weight-sensitivity", asyncHandler(async (req, res) =>
  sendSuccess(res, "MARCOS weight sensitivity fetched", await readMarcosWeightSensitivity({
    issueId: req.params.id, userId: req.uid, query: req.query,
  }))));
router.get("/finished/:id/aras/weight-sensitivity", asyncHandler(async (req, res) =>
  sendSuccess(res, "ARAS weight sensitivity fetched", await readArasWeightSensitivity({
    issueId: req.params.id, userId: req.uid, query: req.query,
  }))));
router.get("/finished/:id/edas/weight-sensitivity", asyncHandler(async (req, res) =>
  sendSuccess(res, "EDAS weight sensitivity fetched", await readEdasWeightSensitivity({
    issueId: req.params.id, userId: req.uid, query: req.query,
  }))));
router.get("/finished/:id/experimental-lab/waspas", asyncHandler(async (req, res) =>
  sendSuccess(res, "WASPAS experiments fetched", await readWaspasExperiments({ issueId: req.params.id, userId: req.uid }))));
router.post("/finished/:id/experimental-lab/waspas/preview", asyncHandler(async (req, res) =>
  sendSuccess(res, "WASPAS preview calculated", await previewWaspasExperiment({ issueId: req.params.id, userId: req.uid, body: req.body }))));
router.post("/finished/:id/experimental-lab/waspas/confirm", asyncHandler(async (req, res) =>
  sendSuccess(res, "WASPAS preview confirmed", await previewWaspasExperiment({ issueId: req.params.id, userId: req.uid, body: req.body, confirm: true }))));
router.post("/finished/:id/experimental-lab/waspas/scenario", asyncHandler(async (req, res) => {
  const result = await createWaspasLabScenario({ issueId: req.params.id, userId: req.uid, body: req.body });
  if (result.status === "pending") res.set("Retry-After", "2");
  return sendSuccess(res, "WASPAS scenario", result, result.status === "pending" ? 202 : 201);
}));
router.get("/finished/:id/experimental-lab/vikor", asyncHandler(async (req, res) =>
  sendSuccess(res, "VIKOR Lab fetched", await readVikorStrategyLab({ issueId: req.params.id, userId: req.uid }))));
router.get("/finished/:id/experimental-lab/vikor/weights", asyncHandler(async (req, res) =>
  sendSuccess(res, "VIKOR weight Lab fetched", await readVikorWeightsLab({ issueId: req.params.id, userId: req.uid }))));
router.post("/finished/:id/experimental-lab/vikor/weights-preview", asyncHandler(async (req, res) =>
  sendSuccess(res, "VIKOR weight preview calculated", await previewVikorWeights({ issueId: req.params.id, userId: req.uid, body: req.body }))));
router.get("/finished/:id/experimental-lab/vikor/weight-sensitivity", asyncHandler(async (req, res) =>
  sendSuccess(res, "VIKOR weight sensitivity fetched", await readVikorWeightSensitivity({
    issueId: req.params.id, userId: req.uid, query: req.query,
  }))));
router.post("/finished/:id/experimental-lab/vikor/preview", asyncHandler(async (req, res) =>
  sendSuccess(res, "VIKOR preview calculated", await previewVikorStrategy({ issueId: req.params.id, userId: req.uid, body: req.body }))));
router.post("/finished/:id/experimental-lab/vikor/scenario", asyncHandler(async (req, res) => {
  const result = await createVikorLabIssueScenario({ issueId: req.params.id, userId: req.uid, body: req.body });
  if (result.status === "pending") res.set("Retry-After", "2");
  return sendSuccess(res, "VIKOR scenario", result, result.status === "pending" ? 202 : 201);
}));
router.get("/finished/:id/experimental-lab", asyncHandler(async (req, res) =>
  sendSuccess(res, "Experimental lab fetched", await getExperimentalLab({ issueId: req.params.id, userId: req.uid }))));
router.post("/finished/:id/experimental-lab/preview", asyncHandler(async (req, res) =>
  sendSuccess(res, "Experimental preview calculated", await previewExperimentalLab({ issueId: req.params.id, userId: req.uid, body: req.body }))));
router.post("/finished/:id/experimental-lab/slider-curve", asyncHandler(async (req, res) =>
  sendSuccess(res, "Slider curve calculated", await getTopsisSliderCurve({ issueId: req.params.id, userId: req.uid, body: req.body }))));
router.post("/finished/:id/experimental-lab/sensitivity", asyncHandler(async (req, res) =>
  sendSuccess(res, "Criterion sensitivity calculated", await getCriterionSensitivity({ issueId: req.params.id, userId: req.uid, body: req.body }))));
router.post("/finished/:id/experimental-lab/run", asyncHandler(async (req, res) => {
  const result = await runExperimentalLab({ issueId: req.params.id, userId: req.uid, body: req.body });
  const pending = result.status === "pending";
  if (pending) res.set("Retry-After", "2");
  return sendSuccess(res, "Experimental lab run", result, pending ? 202 : 200);
}));

router.delete("/:id", asyncHandler(removeIssue));

router.post("/:id/leave", asyncHandler(leaveIssue));

router.patch("/:id/experts", asyncHandler(editExperts));

router.post(
  "/:id/invitation-response",
  asyncHandler(changeInvitationStatus)
);

router.get("/notifications", asyncHandler(getNotifications));

router.post("/notifications/read-all", asyncHandler(markAllNotificationsAsRead));

router.delete(
  "/notifications/:notificationId",
  asyncHandler(removeNotificationById)
);

router.post("/:id/evaluations/:stage/send", asyncHandler(saveIssueEvaluationByStage));
router.post("/:id/evaluations/:stage/submit", asyncHandler(submitIssueEvaluationByStage));
router.post("/:id/evaluations/:stage/compute", asyncHandler(computeEvaluationStage));
router.get("/:id/evaluations/:stage", asyncHandler(getIssueEvaluationByStage));

router
  .route("/:id/scenarios")
  .get(asyncHandler(getIssueScenarios))
  .post(asyncHandler(createIssueScenario));

router
  .route("/scenarios/:scenarioId")
  .get(asyncHandler(getScenarioById))
  .delete(asyncHandler(removeScenario));

export default router;
