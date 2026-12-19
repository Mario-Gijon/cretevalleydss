import mongoose from "mongoose";

import { endSessionSafely } from "../../../utils/common/mongoose.js";
import { editIssueExperts } from "./editIssueExperts.js";
import { createIssueEventOperationMetadata } from "../events/index.js";

export const editIssueExpertsWorkflow = async ({
  issueId,
  userId,
  expertsToAdd,
  expertsToRemove,
  expertWeightsByEmail,
  hasExpertWeightsByEmail,
  startSession = () => mongoose.startSession(),
  editExperts = editIssueExperts,
  beforeSessionCleanup = (result) => result,
}) => {
  const session = await startSession();
  const eventMetadata = createIssueEventOperationMetadata();

  try {
    let result = null;

    await session.withTransaction(async () => {
      result = await editExperts({
        issueId,
        userId,
        expertsToAdd,
        expertsToRemove,
        expertWeightsByEmail,
        hasExpertWeightsByEmail,
        ...eventMetadata,
        session,
      });
    });

    return await beforeSessionCleanup(result);
  } finally {
    await endSessionSafely(session);
  }
};
