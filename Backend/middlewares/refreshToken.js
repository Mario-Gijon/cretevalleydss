import { rotateRefreshSession } from "../services/authSession.service.js";
import {
  clearGisAccessCookie,
  clearRefreshTokenCookie,
  setGisAccessCookie,
  setRefreshTokenCookie,
} from "../services/token.service.js";
import {
  createInternalError,
} from "../utils/common/errors.js";
import { sendSuccess } from "../utils/common/responses.js";

export const refreshToken = async (req, res, next) => {
  try {
    const result = await rotateRefreshSession({
      claims: req.refreshClaims,
      presentedToken: req.refreshToken,
    });
    setRefreshTokenCookie(res, result.refreshToken, result.refreshExpiresAt);
    setGisAccessCookie(res, result.accessToken, result.accessExpiresIn);

    return sendSuccess(res, "Access token refreshed successfully.", {
      token: result.accessToken,
      expiresIn: result.accessExpiresIn,
    });
  } catch (error) {
    if (error?.statusCode === 401) {
      clearRefreshTokenCookie(res);
      clearGisAccessCookie(res);
      return next(error);
    }
    return next(createInternalError("Refresh token failed.", {
      expose: false,
      cause: error,
    }));
  }
};
