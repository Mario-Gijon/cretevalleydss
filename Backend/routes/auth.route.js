import { Router } from "express";

import { asyncHandler } from "../middlewares/asyncHandler.js";

import {
  loginUser,
  signupUser,
  logout,
  logoutAll,
  deleteAccount,
  updatePassword,
  accountConfirm,
  infoUser,
  modifyUniversity,
  modifyName,
  modifyEmail,
  confirmEmailChange,
} from "../controllers/auth.controller.js";

import { requireToken } from "../middlewares/requireToken.js";
import { refreshToken } from "../middlewares/refreshToken.js";
import {
  signupValidationRules,
  loginValidationRules,
  updatePasswordValidationRules,
  newUniversityValidationRules,
  newNameValidationRules,
  newEmailValidationRules,
} from "../middlewares/authValidations.js";
import { requireRefreshToken } from "../middlewares/requireRefreshToken.js";
import { requireAdmin } from "../middlewares/requireAdmin.js";
import { requireGisAccessCookie } from "../middlewares/requireGisAccessCookie.js";
import { requireGisServiceToken } from "../middlewares/requireGisServiceToken.js";
import { getGisIssueAlternatives, listGisIssues, verifyGisReader, verifyGisSession } from "../controllers/gisSession.controller.js";
import { sendSuccess } from "../utils/common/responses.js";

import issueDraftRouter from "./issueDraft.route.js";
import { checkGisHandoff } from "../controllers/gisIntegration.controller.js";

const router = Router();

router.post("/signup", signupValidationRules, asyncHandler(signupUser));

router.post("/login", loginValidationRules, asyncHandler(loginUser));

router.post("/logout", asyncHandler(logout));
router.post("/logout-all", requireToken, asyncHandler(logoutAll));

router.get("/me", requireToken, asyncHandler(infoUser));
router.use("/gis/drafts", issueDraftRouter);
router.get("/gis/me", requireGisAccessCookie, asyncHandler(infoUser));
router.post("/gis/handoff", requireGisAccessCookie, checkGisHandoff);
router.get("/gis/users/:userId", requireGisServiceToken, asyncHandler(verifyGisReader));
router.get("/gis/sessions/:sessionId", requireGisServiceToken, asyncHandler(verifyGisSession));
router.get("/gis/issues", requireGisAccessCookie, asyncHandler(listGisIssues));
router.get("/gis/issues/:issueId/alternatives", requireGisServiceToken, asyncHandler(getGisIssueAlternatives));
router.delete("/me", requireToken, asyncHandler(deleteAccount));

router.put(
  "/me/password",
  requireToken,
  updatePasswordValidationRules,
  asyncHandler(updatePassword)
);

router.patch(
  "/me/university",
  requireToken,
  newUniversityValidationRules,
  asyncHandler(modifyUniversity)
);

router.patch(
  "/me/name",
  requireToken,
  newNameValidationRules,
  asyncHandler(modifyName)
);

router.patch(
  "/me/email",
  requireToken,
  newEmailValidationRules,
  asyncHandler(modifyEmail)
);

router.get("/refresh", requireRefreshToken, refreshToken);

router.get("/account/confirm/:token", asyncHandler(accountConfirm));

router.get("/email-change/confirm/:token", asyncHandler(confirmEmailChange));

router.get("/admin/check", requireToken, requireAdmin, (req, res) => {
  return sendSuccess(res, "Admin access granted");
});

export default router;
