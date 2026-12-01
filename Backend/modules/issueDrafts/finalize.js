import { IssueDraft } from "../../models/IssueDrafts.js";
import { createBadRequestError } from "../../utils/common/errors.js";
import { createIssueWorkflow } from "../issues/creation/index.js";
import { draftConflict, draftFilter, getDraft } from "./store.js";

function resultOf(draft) {
  return { issueName: draft.issueName, issueId: String(draft.issue) };
}

export async function createIssueFromDraft({ id, owner, version, run = createIssueWorkflow }) {
  const draft = await getDraft(id, owner);
  if (draft.version !== version) throw draftConflict();
  if (draft.state === "completed") return resultOf(draft);
  if (draft.state !== "active") throw draftConflict();
  if (!draft.submission) throw createBadRequestError("Save the final draft before creating the issue.");

  const exactDraft = { ...draftFilter(id, owner), version };
  try {
    return await run({
      issueInfo: draft.submission,
      ownerUserId: owner,
      finalizeDraft: {
        async claim(session) {
          const claimed = await IssueDraft.updateOne(
            { ...exactDraft, state: "active" },
            { $set: { state: "completed" } },
            { session },
          );
          if (claimed.matchedCount !== 1) throw draftConflict();
        },
        async complete(session, result) {
          const completed = await IssueDraft.updateOne(
            { ...exactDraft, state: "completed" },
            { $set: { issue: result.issueId, issueName: result.issueName, wizard: {}, gis: {}, submission: null } },
            { session },
          );
          if (completed.matchedCount !== 1) throw draftConflict();
        },
      },
    });
  } catch (error) {
    const latest = await getDraft(id, owner);
    if (latest.state === "completed" && latest.version === version) return resultOf(latest);
    throw error;
  }
}
