import { afterEach, describe, expect, it, vi } from "vitest";

import { createIssueWorkflow } from "../../../modules/issues/creation/index.js";
import { editIssueExpertsWorkflow } from "../../../modules/issues/participants/index.js";
import { IssueExecutionAttempt } from "../../../models/IssueExecutionAttempts.js";

const createSession = (events) => ({
  withTransaction: vi.fn(async (operation) => {
    events.push("transaction:start");
    await operation();
    events.push("transaction:commit");
  }),
  endSession: vi.fn(async () => {
    events.push("session:end");
  }),
});

describe("issue workflow transaction and side-effect ordering", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("commits and responds before ending the issue-creation session", async () => {
    const events = [];
    const session = createSession(events);
    const prepare = vi.fn(async () => {
      events.push("prepare");
      return { prepared: true };
    });
    const persist = vi.fn(async ({ session: receivedSession }) => {
      expect(receivedSession).toBe(session);
      events.push("persist");
      return {
        issueName: "Contract issue",
      };
    });

    await expect(
      createIssueWorkflow({
        issueInfo: { name: "input" },
        ownerUserId: "owner-id",
        prepare,
        persist,
        startSession: async () => session,
        beforeSessionCleanup: (result) => {
          events.push("response");
          return result;
        },
      })
    ).resolves.toEqual({ issueName: "Contract issue" });

    expect(events).toEqual([
      "prepare",
      "transaction:start",
      "persist",
      "transaction:commit",
      "response",
      "session:end",
    ]);
  });

  it("does not respond with success when issue creation persistence fails", async () => {
    const events = [];
    const persistenceError = new Error("persistence failed");
    const session = {
      withTransaction: vi.fn(async (operation) => operation()),
      endSession: vi.fn(async () => {
        events.push("session:end");
      }),
    };
    const beforeSessionCleanup = vi.fn();
    vi.spyOn(IssueExecutionAttempt, "findOne").mockReturnValue({
      sort: vi.fn().mockResolvedValue(null),
    });

    await expect(
      createIssueWorkflow({
        issueInfo: {},
        ownerUserId: "owner-id",
        beforeSessionCleanup,
        prepare: async () => ({}),
        persist: async () => {
          throw persistenceError;
        },
        startSession: async () => session,
      })
    ).rejects.toBe(persistenceError);

    expect(beforeSessionCleanup).not.toHaveBeenCalled();
    expect(events).toEqual(["session:end"]);
  });

  it("commits participant edits before responding, then ends the session", async () => {
    const events = [];
    const session = createSession(events);

    await editIssueExpertsWorkflow({
      issueId: "issue-id",
      userId: "owner-id",
      expertsToAdd: ["expert@example.com"],
      expertsToRemove: [],
      expertWeightsByEmail: null,
      hasExpertWeightsByEmail: false,
      editExperts: async () => {
        events.push("edit");
        return {
          issueName: "Issue",
        };
      },
      startSession: async () => session,
      beforeSessionCleanup: () => {
        events.push("response");
      },
    });

    expect(events).toEqual([
      "transaction:start",
      "edit",
      "transaction:commit",
      "response",
      "session:end",
    ]);
  });
});
