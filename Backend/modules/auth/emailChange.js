import { User } from "../../models/Users.js";
import { revokeUserAuthSessions } from "../../services/authSession.service.js";
import {
  createBadRequestError,
  createConflictError,
  createNotFoundError,
} from "../../utils/common/errors.js";
import { applyOptionalSession } from "../../utils/common/mongoose.js";
import { normalizeEmail } from "../../utils/common/strings.js";

export const requestAuthenticatedUserEmailChange = async ({
  userId,
  newEmail,
  currentPassword,
  session,
}) => {
  const cleanEmail = normalizeEmail(newEmail);
  if (!cleanEmail) {
    throw createBadRequestError("New email is required", { field: "newEmail" });
  }

  const user = await applyOptionalSession(User.findById(userId), session);
  if (!user || user.isDeleted === true) {
    throw createNotFoundError("User not found", { field: "userId" });
  }

  if (typeof currentPassword !== "string" || !currentPassword ||
      !(await user.comparePassword(currentPassword))) {
    throw createBadRequestError("Current password is incorrect", {
      field: "currentPassword",
    });
  }

  if (normalizeEmail(user.email) === cleanEmail) {
    throw createBadRequestError("New email must be different from the current email", {
      field: "newEmail",
    });
  }

  const emailInUse = await applyOptionalSession(User.exists({ email: cleanEmail }), session);
  if (emailInUse) {
    throw createConflictError("Email already registered", { field: "newEmail" });
  }

  user.email = cleanEmail;
  user.authVersion = Number(user.authVersion ?? 0) + 1;
  try {
    await user.save({ session });
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.email) {
      throw createConflictError("Email already registered", { field: "newEmail" });
    }
    throw error;
  }

  await revokeUserAuthSessions({ userId: user._id, reason: "email_changed", session });
  return { message: "Email changed successfully" };
};
