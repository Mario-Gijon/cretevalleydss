import { afterEach, describe, expect, it, vi } from "vitest";

const stores = vi.hoisted(() => ({
  participationFindOne: vi.fn(),
  exitFindOne: vi.fn(),
}));

vi.mock("../models/Participations.js", () => ({
  Participation: { findOne: (...args) => stores.participationFindOne(...args) },
}));
vi.mock("../models/ExitUserIssue.js", () => ({
  ExitUserIssue: { findOne: (...args) => stores.exitFindOne(...args) },
}));

const { assertUserCanAccessIssue } = await import("../modules/issues/shared/queries.js");

const ownerId = "a".repeat(24);
const expertId = "b".repeat(24);
const strangerId = "c".repeat(24);
const issue = { _id: "d".repeat(24), ownerId, active: true };

function queryResult(value) {
  return {
    select: vi.fn().mockReturnThis(),
    session: vi.fn().mockReturnThis(),
    lean: vi.fn().mockResolvedValue(value),
  };
}

afterEach(() => {
  stores.participationFindOne.mockReset();
  stores.exitFindOne.mockReset();
});

describe("DSS Issue access for GIS snapshots", () => {
  it("allows the owner of an active issue", async () => {
    await expect(assertUserCanAccessIssue({ issue, userId: ownerId })).resolves.toBe(issue);
    expect(stores.participationFindOne).not.toHaveBeenCalled();
    expect(stores.exitFindOne).not.toHaveBeenCalled();
  });

  it("allows an expert only with accepted participation", async () => {
    stores.participationFindOne.mockReturnValue(queryResult({ _id: "participation" }));

    await expect(assertUserCanAccessIssue({ issue, userId: expertId })).resolves.toBe(issue);
    expect(stores.participationFindOne).toHaveBeenCalledWith({
      issue: issue._id,
      expert: expertId,
      invitationStatus: "accepted",
    });
  });

  it("rejects a user without an accepted participation", async () => {
    stores.participationFindOne.mockReturnValue(queryResult(null));

    await expect(assertUserCanAccessIssue({ issue, userId: strangerId }))
      .rejects.toMatchObject({ statusCode: 403 });
    expect(stores.participationFindOne).toHaveBeenCalledWith({
      issue: issue._id,
      expert: strangerId,
      invitationStatus: "accepted",
    });
  });

  it.each(["pending", "declined", "revoked"])("denies invitations that are %s", async (invitationStatus) => {
    stores.participationFindOne.mockImplementation((query) => queryResult(query.invitationStatus === invitationStatus
      ? { _id: "not-currently-accepted" } : null));
    await expect(assertUserCanAccessIssue({ issue, userId: expertId })).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rechecks acceptance each time and denies a finished Issue hidden by the expert", async () => {
    const finishedIssue = { ...issue, active: false };
    stores.participationFindOne.mockReturnValue(queryResult({ _id: "participation" }));
    stores.exitFindOne.mockReturnValueOnce(queryResult(null)).mockReturnValueOnce(queryResult({ _id: "hidden" }));
    await expect(assertUserCanAccessIssue({ issue: finishedIssue, userId: expertId })).resolves.toBe(finishedIssue);
    await expect(assertUserCanAccessIssue({ issue: finishedIssue, userId: expertId })).rejects.toMatchObject({ statusCode: 403 });
    stores.participationFindOne.mockReturnValue(queryResult(null));
    await expect(assertUserCanAccessIssue({ issue: finishedIssue, userId: expertId })).rejects.toMatchObject({ statusCode: 403 });
  });
});
