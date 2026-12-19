import { User } from "../../models/Users.js";
import { createBadRequestError } from "../../utils/common/errors.js";


const createLoginFieldError = (field, message) =>
  createBadRequestError(message, { field });

export const loginUser = async ({ email, password }) => {
  const cleanEmail = String(email ?? "").trim().toLowerCase();
  const rawPassword = String(password ?? "");

  if (!cleanEmail) {
    throw createLoginFieldError("email", "Email is required");
  }

  if (!rawPassword) {
    throw createLoginFieldError("password", "Password is required");
  }

  const user = await User.findOne({
    email: cleanEmail,
    isDeleted: { $ne: true },
  });

  if (!user) {
    throw createLoginFieldError("email", "User does not exist");
  }

  if (!user.accountConfirm) {
    throw createLoginFieldError("email", "Account is inactive");
  }

  const isValidPassword = await user.comparePassword(rawPassword);

  if (!isValidPassword) {
    throw createLoginFieldError("password", "Incorrect password");
  }

  const role = user.role ?? "user";

  return {
    userId: user._id,
    message: "Login successful",
    role,
    authVersion: Number(user.authVersion ?? 0),
    isAdmin: role === "admin",
  };
};
