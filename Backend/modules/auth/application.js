import { runManualTransaction, runWithTransaction } from "../../utils/common/mongoose.js";
import { User } from "../../models/Users.js";
import { revokeUserAuthSessions } from "../../services/authSession.service.js";
import { createUnauthorizedError } from "../../utils/common/errors.js";
import { createIssueEventOperationMetadata } from "../issues/events/index.js";
import {
  createSignupAccount,
  deleteAuthenticatedUserAccount,
} from "./account.js";
import { requestAuthenticatedUserEmailChange } from "./emailChange.js";
import {
  updateAuthenticatedUserName,
  updateAuthenticatedUserPassword,
  updateAuthenticatedUserUniversity,
} from "./profile.js";

export const updateAuthenticatedPassword = ({
  userId,
  newPassword,
  repeatNewPassword,
  beforeSessionCleanup,
}) =>
  runManualTransaction((session) =>
    updateAuthenticatedUserPassword({
      userId,
      newPassword,
      repeatNewPassword,
      session,
    }),
    { onSuccessBeforeCleanup: beforeSessionCleanup }
  );

export const revokeAllAuthenticatedSessions = ({ userId, beforeSessionCleanup }) =>
  runManualTransaction(async (session) => {
    const updatedUser = await User.updateOne(
      { _id: userId, isDeleted: { $ne: true } },
      { $inc: { authVersion: 1 } },
      { session }
    );
    if (updatedUser.matchedCount !== 1) {
      throw createUnauthorizedError("User session is no longer active.");
    }
    await revokeUserAuthSessions({ userId, reason: "global_logout", session });
    return { message: "All sessions revoked successfully" };
  }, { onSuccessBeforeCleanup: beforeSessionCleanup });

export const updateAuthenticatedUniversity = ({
  userId,
  newUniversity,
  beforeSessionCleanup,
}) =>
  runManualTransaction((session) =>
    updateAuthenticatedUserUniversity({
      userId,
      newUniversity,
      session,
    }),
    { onSuccessBeforeCleanup: beforeSessionCleanup }
  );

export const updateAuthenticatedName = ({
  userId,
  newName,
  beforeSessionCleanup,
}) =>
  runManualTransaction((session) =>
    updateAuthenticatedUserName({
      userId,
      newName,
      session,
    }),
    { onSuccessBeforeCleanup: beforeSessionCleanup }
  );

export const requestAuthenticatedEmailChange = ({
  userId,
  newEmail,
  currentPassword,
  beforeSessionCleanup,
}) =>
  runWithTransaction(
    (session) =>
      requestAuthenticatedUserEmailChange({ userId, newEmail, currentPassword, session }),
    { onSuccessBeforeCleanup: beforeSessionCleanup }
  );

export const signupAccount = ({ payload, beforeSessionCleanup }) =>
  runManualTransaction(
    (session) => createSignupAccount({ payload, session }),
    { onSuccessBeforeCleanup: beforeSessionCleanup }
  );

export const deleteAuthenticatedAccount = ({
  userId,
  beforeSessionCleanup,
}) => {
  const eventMetadata = createIssueEventOperationMetadata();

  return runManualTransaction(
    (session) =>
      deleteAuthenticatedUserAccount({
        userId,
        ...eventMetadata,
        session,
      }),
    { onSuccessBeforeCleanup: beforeSessionCleanup }
  );
};
