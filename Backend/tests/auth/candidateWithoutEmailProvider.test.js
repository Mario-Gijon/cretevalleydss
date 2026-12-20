import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthSession } from "../../models/AuthSessions.js";
import { Participation } from "../../models/Participations.js";
import { User } from "../../models/Users.js";
import { createSignupAccount } from "../../modules/auth/account.js";
import { requestAuthenticatedEmailChange } from "../../modules/auth/application.js";
import { loginUser } from "../../modules/auth/session.js";
import { getNotificationsPayload } from "../../modules/issues/notifications/getNotificationsPayload.js";
import { respondToIssueInvitation } from "../../modules/issues/notifications/respondToIssueInvitation.js";
import { editIssueExperts } from "../../modules/issues/participants/editIssueExperts.js";
import { createAuthenticatedSession, findActiveAuthenticatedSession } from "../../services/authSession.service.js";
import { setupMongoDbTestHooks } from "../setup/database.js";
import { createConfirmedUser, createIssueCriteriaFixture, createIssueFixture } from "../setup/fixtures.js";

setupMongoDbTestHooks();
afterEach(() => vi.unstubAllGlobals());

describe("candidate without an email provider", () => {
  it("signs up, changes email, revokes sessions and receives an expert invitation", async () => {
    const fetch = vi.fn(() => { throw new Error("External requests are disabled in this test."); });
    vi.stubGlobal("fetch", fetch);
    const password = randomBytes(24).toString("base64url");
    const oldEmail = "candidate-old@example.com";
    const newEmail = "candidate-new@example.com";

    await createSignupAccount({ payload: {
      name: "Synthetic candidate", university: "Test", email: oldEmail, password,
    } });
    const login = await loginUser({ email: oldEmail, password });
    const candidateId = login.userId;
    const session = await createAuthenticatedSession({
      userId: candidateId, role: login.role, authVersion: login.authVersion,
    });

    await requestAuthenticatedEmailChange({ userId: candidateId, newEmail, currentPassword: password });
    expect(await findActiveAuthenticatedSession({
      userId: candidateId, sessionId: session.sessionId, authVersion: login.authVersion,
    })).toBeNull();
    expect((await AuthSession.findById(session.sessionId).lean()).status).toBe("revoked");
    await expect(loginUser({ email: oldEmail, password })).rejects.toMatchObject({ statusCode: 400 });
    const updatedLogin = await loginUser({ email: newEmail, password });
    expect(String(updatedLogin.userId) === String(candidateId)).toBe(true);

    const owner = await createConfirmedUser();
    const issue = await createIssueFixture({ ownerId: owner._id });
    await createIssueCriteriaFixture({ issueId: issue._id, leafNames: ["Criterion"] });
    await editIssueExperts({
      issueId: issue._id, userId: owner._id, expertsToAdd: [newEmail], expertsToRemove: [],
    });
    const invitation = await Participation.findOne({ issue: issue._id, expert: candidateId }).lean();
    expect(invitation.invitationStatus).toBe("pending");
    const candidateNotifications = await getNotificationsPayload({ userId: candidateId });
    expect(candidateNotifications.notifications.some((item) => item.header === "Invitation")).toBe(true);

    await respondToIssueInvitation({ issueId: issue._id, userId: candidateId, action: "declined" });
    expect((await Participation.findById(invitation._id).lean()).invitationStatus).toBe("declined");
    const ownerNotifications = await getNotificationsPayload({ userId: owner._id });
    expect(ownerNotifications.notifications.length).toBeGreaterThan(0);
    expect(await User.countDocuments({ email: newEmail })).toBe(1);
    expect(fetch).not.toHaveBeenCalled();
  });
});
