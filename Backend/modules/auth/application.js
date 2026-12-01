import {
  sendEmailChangeConfirmation,
  sendVerificationEmail,
} from "../../services/email.service.js";
import { runManualTransaction } from "../../utils/common/mongoose.js";
import { User } from "../../models/Users.js";
import { revokeUserAuthSessions } from "../../services/authSession.service.js";
import { createUnauthorizedError } from "../../utils/common/errors.js";
import { createIssueEventOperationMetadata } from "../issues/events/index.js";
import {
  confirmAccount,
  createSignupAccount,
  deleteAuthenticatedUserAccount,
} from "./account.js";
import {
  confirmAuthenticatedUserEmailChange,
  requestAuthenticatedUserEmailChange,
} from "./emailChange.js";
import {
  updateAuthenticatedUserName,
  updateAuthenticatedUserPassword,
  updateAuthenticatedUserUniversity,
} from "./profile.js";

const runCommittedAuthMutationWithSideEffect = ({
  mutation,
  afterCommit,
  beforeSessionCleanup,
}) =>
  runManualTransaction(mutation, {
    onSuccessBeforeCleanup: async (result) => {
      await afterCommit(result);
      return beforeSessionCleanup
        ? beforeSessionCleanup(result)
        : result;
    },
  });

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

export const requestAuthenticatedEmailChange = async ({
  userId,
  newEmail,
  beforeSessionCleanup,
}) => {
  return runCommittedAuthMutationWithSideEffect({
    mutation: (session) =>
      requestAuthenticatedUserEmailChange({
        userId,
        newEmail,
        session,
      }),
    afterCommit: (result) =>
      sendEmailChangeConfirmation(result.emailChangeConfirmation),
    beforeSessionCleanup,
  });
};

export const confirmAuthenticatedEmailChange = ({
  token,
  beforeSessionCleanup,
  onErrorBeforeSessionCleanup,
}) =>
  runManualTransaction((session) =>
    confirmAuthenticatedUserEmailChange({
      token,
      session,
    }),
    {
      onSuccessBeforeCleanup: beforeSessionCleanup,
      onErrorBeforeCleanup: onErrorBeforeSessionCleanup,
    }
  );

export const signupAccount = async ({ payload, beforeSessionCleanup }) => {
  return runCommittedAuthMutationWithSideEffect({
    mutation: (session) =>
      createSignupAccount({
        payload,
        session,
      }),
    afterCommit: (result) => sendVerificationEmail(result.verificationEmail),
    beforeSessionCleanup,
  });
};

export const confirmSignupAccount = ({
  token,
  beforeSessionCleanup,
  onErrorBeforeSessionCleanup,
}) =>
  runManualTransaction((session) =>
    confirmAccount({
      token,
      session,
    }),
    {
      onSuccessBeforeCleanup: beforeSessionCleanup,
      onErrorBeforeCleanup: onErrorBeforeSessionCleanup,
    }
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
