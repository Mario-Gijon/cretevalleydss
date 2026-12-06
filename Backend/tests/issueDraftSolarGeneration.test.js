import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockedGetDraft } = vi.hoisted(() => ({ mockedGetDraft: vi.fn() }));
vi.mock("../modules/issueDrafts/store.js", async (importOriginal) => ({
  ...(await importOriginal()),
  getDraft: mockedGetDraft,
}));

import { generateIssueDraft } from "../modules/issueDrafts/generate.js";

const criterion = "solar-irradiation-mean-pvgis6-sarah3-horizontal-2014-2024";
const sessionId = "a-session-id";
const owner = "a".repeat(24);
const alternative = {
  projectId: "a3000000-0000-0000-0000-000000000001",
  geometryId: "a4000000-0000-0000-0000-000000000001",
  version: "e".repeat(64),
};
const sessionBindingHash = createHash("sha256").update(sessionId).digest("hex");

function makeDraft(reviewedPreparation = null) {
  return {
    _id: "a5000000-0000-0000-0000-000000000001",
    owner,
    state: "active",
    version: 3,
    gis: { step: 2, alternatives: [{ ...alternative, name: "Solar fixture", type: "Polygon" }], criteria: [criterion], reviewedPreparation },
    wizard: { alternatives: [], criteria: [], selectedModel: { apiModelKey: "topsis", isMultiCriteria: true } },
  };
}

function validReview(overrides = {}) {
  return {
    state: "reviewed",
    formatVersion: "issue-preparation-sha256-v1",
    fingerprint: "f".repeat(64),
    draftVersion: 3,
    alternatives: [{ ...alternative }],
    criteria: [criterion],
    solarEligibility: { state: "eligible", eligible: true, reasons: [] },
    sessionBindingHash,
    ...overrides,
  };
}

describe("solar draft generation preconditions", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rejects direct solar generation without an exact current review", async () => {
    mockedGetDraft.mockResolvedValue(makeDraft());
    const publish = vi.fn();
    await expect(generateIssueDraft({
      id: "a5000000-0000-0000-0000-000000000001", owner, version: 3, mode: "append", sessionId, publish,
    })).rejects.toMatchObject({ statusCode: 409, code: "GIS_PREPARATION_NOT_REVIEWED" });
    expect(publish).not.toHaveBeenCalled();
  });

  it.each([
    ["another version", validReview({ draftVersion: 2 })],
    ["another session", validReview({ sessionBindingHash: "b".repeat(64) })],
    ["a different criterion order", validReview({ criteria: ["geometry-area-ha", criterion] })],
    ["a different geometry version", validReview({ alternatives: [{ ...alternative, version: "d".repeat(64) }] })],
  ])("rejects a review bound to %s", async (_label, review) => {
    mockedGetDraft.mockResolvedValue(makeDraft(review));
    const publish = vi.fn();
    await expect(generateIssueDraft({
      id: "a5000000-0000-0000-0000-000000000001", owner, version: 3, mode: "append", sessionId, publish,
    })).rejects.toMatchObject({ statusCode: 409, code: "GIS_PREPARATION_NOT_REVIEWED" });
    expect(publish).not.toHaveBeenCalled();
  });

  it("rejects a fresh review when GIS says solar coverage is blocked", async () => {
    mockedGetDraft.mockResolvedValue(makeDraft(validReview({
      solarEligibility: { state: "blocked", eligible: false, reasons: [{ reason: "partial_data" }] },
    })));
    const publish = vi.fn();
    await expect(generateIssueDraft({
      id: "a5000000-0000-0000-0000-000000000001", owner, version: 3, mode: "append", sessionId, publish,
    })).rejects.toMatchObject({ statusCode: 422, code: "GIS_SOLAR_NOT_PUBLISHABLE" });
    expect(publish).not.toHaveBeenCalled();
  });

  it("permits the publisher only after a fresh same-session review", async () => {
    mockedGetDraft.mockResolvedValue(makeDraft(validReview()));
    const publish = vi.fn().mockResolvedValue([]);
    await expect(generateIssueDraft({
      id: "a5000000-0000-0000-0000-000000000001", owner, version: 3, mode: "append", sessionId, publish,
    })).rejects.toThrow("different alternative selection");
    expect(publish).toHaveBeenCalledTimes(1);
  });
});
