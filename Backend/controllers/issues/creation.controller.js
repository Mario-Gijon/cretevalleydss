import { createIssueWorkflow } from "../../modules/issues/creation/index.js";
import { requireDraftVersion } from "../../modules/issueDrafts/input.js";
import { createIssueFromDraft } from "../../modules/issueDrafts/finalize.js";
import { sendSuccess } from "../../utils/common/responses.js";

export const createIssue = async (req, res) => {
  const reply = (result) => sendSuccess(
    res, `Issue ${result.issueName} created successfully`, result, 201,
  );
  if (req.body.draftId !== undefined || req.body.draftVersion !== undefined) {
    const version = requireDraftVersion(req.body.draftVersion);
    return reply(await createIssueFromDraft({ id: req.body.draftId, version, owner: req.uid }));
  }
  return createIssueWorkflow({
    issueInfo: req.body.issueInfo,
    ownerUserId: req.uid,
    beforeSessionCleanup: reply,
  });
};
