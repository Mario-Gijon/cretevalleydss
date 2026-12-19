import mongoose from "mongoose";
import { describe, expect, it, vi } from "vitest";

import { User } from "../../models/Users.js";
import { AuthSession } from "../../models/AuthSessions.js";
import { requestAuthenticatedEmailChange } from "../../modules/auth/application.js";
import { createAuthenticatedSession } from "../../services/authSession.service.js";
import { setupMongoDbTestHooks } from "../setup/database.js";
import { createConfirmedUser } from "../setup/fixtures.js";

setupMongoDbTestHooks();

const changeEmail = (user, overrides = {}) =>
  requestAuthenticatedEmailChange({
    userId: user._id,
    newEmail: "new@example.com",
    currentPassword: "Abc123",
    ...overrides,
  });

describe("direct email change", () => {
  it("normalizes the new address and preserves historical fields", async () => {
    const user = await createConfirmedUser({
      email: "old@example.com",
      tokenConfirm: "historical-signup-token",
      emailTokenConfirm: "historical-email-token",
    });

    await expect(changeEmail(user, { newEmail: " NEW@Example.com " }))
      .resolves.toEqual({ message: "Email changed successfully" });

    expect(await User.findById(user._id).lean()).toMatchObject({
      email: "new@example.com",
      authVersion: 1,
      accountConfirm: true,
      tokenConfirm: "historical-signup-token",
      emailTokenConfirm: "historical-email-token",
    });
  });

  it.each([
    [{ newEmail: "" }, "newEmail"],
    [{ newEmail: " OLD@EXAMPLE.COM " }, "newEmail"],
    [{ currentPassword: "incorrect" }, "currentPassword"],
    [{ currentPassword: undefined }, "currentPassword"],
  ])("rejects invalid input %j without modifying the account", async (overrides, field) => {
    const user = await createConfirmedUser({ email: "old@example.com" });
    await expect(changeEmail(user, overrides)).rejects.toMatchObject({ statusCode: 400, field });
    expect(await User.findById(user._id).lean()).toMatchObject({
      email: user.email,
      authVersion: 0,
    });
  });

  it("rejects a missing account", async () => {
    await expect(changeEmail({ _id: new mongoose.Types.ObjectId() }))
      .rejects.toMatchObject({ statusCode: 404, field: "userId" });
  });

  it("rejects an address already used by another account", async () => {
    const user = await createConfirmedUser();
    await createConfirmedUser({ email: "new@example.com" });
    await expect(changeEmail(user)).rejects.toMatchObject({ statusCode: 409, field: "newEmail" });
  });

  it("allows only one concurrent change to claim the same address", async () => {
    await User.init();
    const users = await Promise.all([createConfirmedUser(), createConfirmedUser()]);
    const results = await Promise.allSettled(users.map((user) => changeEmail(user)));
    expect(results.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(results.find(({ status }) => status === "rejected").reason)
      .toMatchObject({ statusCode: 409, field: "newEmail" });
    expect(await User.countDocuments({ email: "new@example.com" })).toBe(1);
  });

  it("rolls back the address and auth version if session revocation fails", async () => {
    const user = await createConfirmedUser();
    const { sessionId } = await createAuthenticatedSession({
      userId: user._id,
      role: user.role,
      authVersion: 0,
    });
    const failure = new Error("Session update failed");
    const revoke = vi.spyOn(AuthSession, "updateMany").mockReturnValueOnce({
      session: vi.fn(),
      then: (_resolve, reject) => reject(failure),
    });
    try {
      await expect(changeEmail(user)).rejects.toBe(failure);
    } finally {
      revoke.mockRestore();
    }

    expect(await User.findById(user._id).lean()).toMatchObject({
      email: user.email,
      authVersion: 0,
    });
    expect((await AuthSession.findById(sessionId)).status).toBe("active");
  });
});
