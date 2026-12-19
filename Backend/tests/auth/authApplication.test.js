import mongoose from "mongoose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const dependencyState = vi.hoisted(() => ({
  createSignupAccount: vi.fn(),
  deleteAuthenticatedUserAccount: vi.fn(),
  requestAuthenticatedUserEmailChange: vi.fn(),
  updateAuthenticatedUserName: vi.fn(),
  updateAuthenticatedUserPassword: vi.fn(),
  updateAuthenticatedUserUniversity: vi.fn(),
}));

vi.mock("../../modules/auth/account.js", () => ({
  createSignupAccount: dependencyState.createSignupAccount,
  deleteAuthenticatedUserAccount: dependencyState.deleteAuthenticatedUserAccount,
}));

vi.mock("../../modules/auth/emailChange.js", () => ({
  requestAuthenticatedUserEmailChange:
    dependencyState.requestAuthenticatedUserEmailChange,
}));

vi.mock("../../modules/auth/profile.js", () => ({
  updateAuthenticatedUserName: dependencyState.updateAuthenticatedUserName,
  updateAuthenticatedUserPassword:
    dependencyState.updateAuthenticatedUserPassword,
  updateAuthenticatedUserUniversity:
    dependencyState.updateAuthenticatedUserUniversity,
}));

import {
  requestAuthenticatedEmailChange,
  signupAccount,
  updateAuthenticatedPassword,
} from "../../modules/auth/application.js";

const createSession = (events, { commitError = null } = {}) => {
  let transactionActive = false;

  return {
    abortTransaction: vi.fn(async () => {
      events.push("abort");
      transactionActive = false;
    }),
    commitTransaction: vi.fn(async () => {
      events.push("commit");
      if (commitError) throw commitError;
      transactionActive = false;
    }),
    endSession: vi.fn(async () => {
      events.push("end");
    }),
    inTransaction: vi.fn(() => transactionActive),
    startTransaction: vi.fn(() => {
      events.push("start");
      transactionActive = true;
    }),
  };
};

describe("auth application use cases", () => {
  let events;
  let session;

  beforeEach(() => {
    events = [];

    for (const dependency of Object.values(dependencyState)) {
      dependency.mockReset();
    }

    session = createSession(events);
    vi.spyOn(mongoose, "startSession").mockResolvedValue(session);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("commits signup before sending the success response", async () => {
    const payload = { email: "mario@example.com" };
    const result = { message: "Signup successful" };
    dependencyState.createSignupAccount.mockImplementation(async (input) => {
      expect(input).toEqual({ payload, session });
      events.push("signup-write");
      return result;
    });

    await expect(signupAccount({
      payload,
      beforeSessionCleanup: (value) => {
        events.push("response");
        return value;
      },
    })).resolves.toEqual(result);

    expect(events).toEqual(["start", "signup-write", "commit", "response", "end"]);
  });

  it("commits the direct email change before sending the success response", async () => {
    session.withTransaction = async (operation) => {
      events.push("start");
      const result = await operation();
      events.push("commit");
      return result;
    };
    const input = {
      userId: "user-id",
      newEmail: "new@example.com",
      currentPassword: "Abc123",
    };
    const result = { message: "Email changed successfully" };
    dependencyState.requestAuthenticatedUserEmailChange.mockImplementation(async (args) => {
      expect(args).toEqual({ ...input, session });
      events.push("email-change-write");
      return result;
    });

    await expect(requestAuthenticatedEmailChange({
      ...input,
      beforeSessionCleanup: (value) => {
        events.push("response");
        return value;
      },
    })).resolves.toEqual(result);

    expect(events).toEqual(["start", "email-change-write", "commit", "response", "end"]);
  });

  it("aborts and ends the transaction when a profile mutation fails", async () => {
    const mutationError = new Error("password mutation failed");

    dependencyState.updateAuthenticatedUserPassword.mockImplementation(async () => {
      events.push("password-write");
      throw mutationError;
    });

    await expect(
      updateAuthenticatedPassword({
        userId: "user-id",
        newPassword: "password1",
        repeatNewPassword: "password1",
      })
    ).rejects.toBe(mutationError);

    expect(events).toEqual(["start", "password-write", "abort", "end"]);
    expect(session.commitTransaction).not.toHaveBeenCalled();
  });

  it("does not send a success response when transaction commit fails", async () => {
    const commitError = new Error("commit failed");
    session = createSession(events, { commitError });
    mongoose.startSession.mockResolvedValue(session);

    dependencyState.createSignupAccount.mockImplementation(async () => {
      events.push("signup-write");
      return {
        message: "Signup successful",
      };
    });

    const beforeSessionCleanup = vi.fn();
    await expect(signupAccount({ payload: {}, beforeSessionCleanup })).rejects.toBe(commitError);

    expect(events).toEqual([
      "start",
      "signup-write",
      "commit",
      "abort",
      "end",
    ]);
    expect(beforeSessionCleanup).not.toHaveBeenCalled();
  });
});
