import { User } from "../models/Users.js";
import { generateToken, setGisAccessCookie } from "../services/token.service.js";
import {
  createInternalError,
  createUnauthorizedError,
} from "../utils/common/errors.js";
import { sendSuccess } from "../utils/common/responses.js";

export const refreshToken = async (req, res, next) => {
  try {
    const user = await User.findOne({
      _id: req.uid,
      isDeleted: { $ne: true },
    })
      .select("role")
      .lean();

    if (!user) {
      return next(createUnauthorizedError("User not found."));
    }

    const role = user.role ?? "user";
    const { token, expiresIn } = generateToken(req.uid, role);
    setGisAccessCookie(res, token, expiresIn);

    return sendSuccess(
      res,
      "Access token refreshed successfully.",
      {
        token,
        expiresIn,
      }
    );
  } catch (error) {
    return next(
      createInternalError("Refresh token failed.", {
        expose: false,
        cause: error,
      })
    );
  }
};
