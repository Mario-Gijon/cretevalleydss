import { afterEach, describe, expect, it, vi } from "vitest";

const stores = vi.hoisted(() => ({
  issue: null,
  alternatives: [],
  actorExists: true,
  accessError: null,
  issueFind: vi.fn(),
  alternativeFind: vi.fn(),
  userExists: vi.fn(),
  assertAccess: vi.fn(),
}));

vi.mock("../models/Issues.js", () => ({
  Issue: {
    findById: (...args) => stores.issueFind(...args),
  },
}));
vi.mock("../models/Alternatives.js", () => ({
  Alternative: {
    find: (...args) => stores.alternativeFind(...args),
  },
}));
vi.mock("../models/Users.js", () => ({
  User: {
    exists: (...args) => stores.userExists(...args),
  },
}));
vi.mock("../modules/issues/shared/queries.js", () => ({
  assertUserCanAccessIssue: (...args) => stores.assertAccess(...args),
}));

const { getGisIssueAlternatives } = await import("../controllers/gisSession.controller.js");

const actorId = "a".repeat(24);
const issueId = "b".repeat(24);
const alternativeA = "c".repeat(24);
const alternativeB = "d".repeat(24);
const alternativeManual = "e".repeat(24);
const publicationA = "8ad75f52-3949-464d-99c9-3c2e9db4010a";
const publicationB = "47dcf6f6-eccb-4ae1-b74b-395646f1d0ab";
const geometryA = "68df24b6-9783-4ae1-a644-ef4c1596da70";
const geometryB = "309545f0-4127-45ed-9cde-8fb464a4e158";
const criterion = "f".repeat(24);

function queryResult(value) {
  return {
    select: vi.fn().mockReturnThis(),
    sort: vi.fn().mockReturnThis(),
    lean: vi.fn().mockResolvedValue(value),
  };
}
function createResponse() {
  const res = { status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  return res;
}
function request() {
  return {
    params: { issueId },
    get: vi.fn((name) => name.toLowerCase() === "x-gis-actor-user" ? actorId : ""),
  };
}

afterEach(() => {
  stores.issue = null;
  stores.alternatives = [];
  stores.actorExists = true;
  stores.accessError = null;
  stores.issueFind.mockReset();
  stores.alternativeFind.mockReset();
  stores.userExists.mockReset();
  stores.assertAccess.mockReset();
});

describe("DSS Issue GIS view context", () => {
  it("returns only the imported geometry references and frozen criterion values", async () => {
    const issue = {
      _id: issueId,
      name: "Snapshot comparison",
      active: false,
      ownerId: actorId,
      gisIntegration: {
        alternatives: [
          { alternative: alternativeA, publicationId: publicationA, geometryId: geometryA },
          { alternative: alternativeB, publicationId: publicationB, geometryId: geometryB },
        ],
        criteria: [{
          criterion,
          publicationId: publicationA,
          gisCriterionId: "mean-elevation",
          sourceName: "Mean elevation",
          unit: "m",
          autoEvaluation: true,
          values: [
            { alternative: alternativeA, value: 823.5, status: "available", unit: "m", geometryId: geometryA },
            { alternative: alternativeB, value: null, status: "insufficient_data", unit: "m", geometryId: geometryB },
          ],
        }],
      },
    };
    stores.userExists.mockResolvedValue({ _id: actorId });
    stores.issueFind.mockReturnValue(queryResult(issue));
    stores.alternativeFind.mockReturnValue(queryResult([
      { _id: alternativeA, name: "North", position: 0 },
      { _id: alternativeB, name: "South", position: 1 },
      { _id: alternativeManual, name: "Manual site", position: 2 },
    ]));
    stores.assertAccess.mockResolvedValue(issue);
    const res = createResponse();

    await getGisIssueAlternatives(request(), res);

    expect(stores.assertAccess).toHaveBeenCalledWith(expect.objectContaining({ issue, userId: actorId }));
    const result = res.json.mock.calls[0][0].data;
    expect(result.issue.status).toBe("finished");
    expect(result.alternatives).toEqual([
      expect.objectContaining({ id: alternativeA, source: { publicationId: publicationA, geometryId: geometryA } }),
      expect.objectContaining({ id: alternativeB, source: { publicationId: publicationB, geometryId: geometryB } }),
      expect.objectContaining({ id: alternativeManual, source: null }),
    ]);
    expect(result.criteria[0].values).toEqual([
      { alternativeId: alternativeA, value: 823.5, status: "available", unit: "m", geometryId: geometryA },
      { alternativeId: alternativeB, value: null, status: "insufficient_data", unit: "m", geometryId: geometryB },
      { alternativeId: alternativeManual, value: null, status: "missing_source", unit: "m", geometryId: null },
    ]);
    expect(result).not.toHaveProperty("ownerId");
  });

  it("rejects an actor that is not authorized for the Issue", async () => {
    const forbidden = new Error("You are not allowed to view GIS alternatives for this issue.");
    forbidden.statusCode = 403;
    stores.userExists.mockResolvedValue({ _id: actorId });
    stores.issueFind.mockReturnValue(queryResult({ _id: issueId, ownerId: "9".repeat(24), active: true }));
    stores.assertAccess.mockRejectedValue(forbidden);

    await expect(getGisIssueAlternatives(request(), createResponse())).rejects.toBe(forbidden);
    expect(stores.alternativeFind).not.toHaveBeenCalled();
  });

  it("does not accept malformed actor or Issue ids", async () => {
    const res = createResponse();
    await getGisIssueAlternatives({
      params: { issueId: "bad" },
      get: () => actorId,
    }, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(stores.userExists).not.toHaveBeenCalled();
  });
});
