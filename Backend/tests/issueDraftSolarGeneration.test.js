import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockedGetDraft, mockedFindOneAndUpdate } = vi.hoisted(() => ({
  mockedGetDraft: vi.fn(), mockedFindOneAndUpdate: vi.fn(),
}));
vi.mock("../modules/issueDrafts/store.js", async (importOriginal) => ({
  ...(await importOriginal()),
  getDraft: mockedGetDraft,
}));
vi.mock("../models/IssueDrafts.js", () => ({ IssueDraft: { findOneAndUpdate: mockedFindOneAndUpdate } }));

import { generateIssueDraft } from "../modules/issueDrafts/generate.js";

const criterion = "solar-irradiation-mean-pvgis6-sarah3-horizontal-2014-2024";
const sessionId = "a-session-id";
const owner = "a".repeat(24);
const alternative = {
  projectId: "a3000000-0000-0000-0000-000000000001",
  geometryId: "a4000000-0000-0000-0000-000000000001",
  version: "e".repeat(64),
};
const preparationFingerprint = "f".repeat(64);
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
    formatVersion: "issue-preparation-sha256-v2",
    fingerprint: preparationFingerprint,
    draftVersion: 3,
    alternatives: [{ ...alternative }],
    criteria: [criterion],
    solarEligibility: { state: "eligible", eligible: true, reasons: [] },
    sessionBindingHash,
    ...overrides,
  };
}

describe("solar draft generation preconditions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedFindOneAndUpdate.mockReturnValue({ lean: () => Promise.resolve(null) });
  });

  it("rejects direct solar generation without an exact current review", async () => {
    mockedGetDraft.mockResolvedValue(makeDraft());
    const publish = vi.fn();
    await expect(generateIssueDraft({
      id: "a5000000-0000-0000-0000-000000000001", owner, version: 3, mode: "append", sessionId,
      preparationFingerprint, publish,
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
      id: "a5000000-0000-0000-0000-000000000001", owner, version: 3, mode: "append", sessionId,
      preparationFingerprint, publish,
    })).rejects.toMatchObject({ statusCode: 409, code: "GIS_PREPARATION_NOT_REVIEWED" });
    expect(publish).not.toHaveBeenCalled();
  });

  it("rejects a valid preparation identity from another tab before publishing", async () => {
    mockedGetDraft.mockResolvedValue(makeDraft(validReview({ fingerprint: "b".repeat(64) })));
    const publish = vi.fn();
    await expect(generateIssueDraft({
      id: "a5000000-0000-0000-0000-000000000001", owner, version: 3, mode: "append", sessionId,
      preparationFingerprint, publish,
    })).rejects.toMatchObject({ statusCode: 409, code: "GIS_PREPARATION_CHANGED" });
    expect(publish).not.toHaveBeenCalled();
  });

  it("requires a syntactically valid client preparation identity", async () => {
    mockedGetDraft.mockResolvedValue(makeDraft(validReview()));
    const publish = vi.fn();
    await expect(generateIssueDraft({
      id: "a5000000-0000-0000-0000-000000000001", owner, version: 3, mode: "append", sessionId, publish,
    })).rejects.toMatchObject({ statusCode: 400, code: "GIS_PREPARATION_FINGERPRINT_INVALID" });
    expect(publish).not.toHaveBeenCalled();
  });

  it("rejects a fresh review when GIS says solar coverage is blocked", async () => {
    mockedGetDraft.mockResolvedValue(makeDraft(validReview({
      solarEligibility: { state: "blocked", eligible: false, reasons: [{ reason: "partial_data" }] },
    })));
    const publish = vi.fn();
    await expect(generateIssueDraft({
      id: "a5000000-0000-0000-0000-000000000001", owner, version: 3, mode: "append", sessionId,
      preparationFingerprint, publish,
    })).rejects.toMatchObject({ statusCode: 422, code: "GIS_SOLAR_NOT_PUBLISHABLE" });
    expect(publish).not.toHaveBeenCalled();
  });

  it("passes the exact preparation identity to GIS after a same-session review", async () => {
    mockedGetDraft.mockResolvedValue(makeDraft(validReview()));
    const publish = vi.fn().mockResolvedValue([]);
    await expect(generateIssueDraft({
      id: "a5000000-0000-0000-0000-000000000001", owner, version: 3, mode: "append", sessionId,
      preparationFingerprint, publish,
    })).rejects.toThrow("different alternative selection");
    expect(publish).toHaveBeenCalledWith(expect.anything(), owner, preparationFingerprint);
  });

  it("returns an idempotent retry only for the exact solar preparation", async () => {
    const generated = {
      ...makeDraft(), version: 4,
      lastGeneration: { version: 3, mode: "append", preparationFingerprint },
    };
    mockedGetDraft.mockResolvedValue(generated);
    await expect(generateIssueDraft({
      id: generated._id, owner, version: 3, mode: "append", sessionId, preparationFingerprint,
      publish: vi.fn(),
    })).resolves.toBe(generated);
    await expect(generateIssueDraft({
      id: generated._id, owner, version: 3, mode: "append", sessionId, preparationFingerprint: "b".repeat(64),
      publish: vi.fn(),
    })).rejects.toMatchObject({ statusCode: 409, code: "DRAFT_CONFLICT" });
  });

  it("keeps the final Mongo CAS bound to the reviewed preparation and session", async () => {
    const draft = makeDraft(validReview());
    const changedReview = validReview({ fingerprint: "b".repeat(64) });
    mockedGetDraft.mockResolvedValueOnce(draft).mockResolvedValueOnce({
      ...draft, gis: { ...draft.gis, reviewedPreparation: changedReview },
    });
    const publicationId = "a5000000-0000-0000-0000-000000000002";
    const compatibilitySha256 = "c".repeat(64);
    const geometryFingerprint = "d".repeat(64);
    const solarCellSource = {
      criterionId: criterion, geometryId: alternative.geometryId, publicationId,
      productId: "pvgis6.annual_irradiation.sarah3.horizontal.2014-2024",
      geometryFingerprint, solarGeometryFingerprint: "e".repeat(64),
      executionFingerprint: "1".repeat(64), contentFingerprint: "2".repeat(64),
      compatibilitySha256,
    };
    const publish = vi.fn().mockResolvedValue([{
      id: publicationId,
      projectId: alternative.projectId,
      alternatives: [{
        geometryId: alternative.geometryId, geometryRevision: 1, geometryFingerprint,
        geometryType: "Polygon", name: "Solar fixture",
      }],
      criteria: [{
        id: criterion, name: "Annual irradiation", description: "", unit: "kWh/m²/year",
        definition_version: "1.0.0", method: "solar-method", category: "solar",
        product_id: solarCellSource.productId,
      }],
      solarCompatibility: { [criterion]: { compatibility_sha256: compatibilitySha256 } },
      solarCellSources: [solarCellSource],
    }]);

    await expect(generateIssueDraft({
      id: draft._id, owner, version: 3, mode: "replace", sessionId, preparationFingerprint, publish,
    })).rejects.toMatchObject({ statusCode: 409, code: "DRAFT_CONFLICT" });
    expect(publish).toHaveBeenCalledTimes(1);
    const [query] = mockedFindOneAndUpdate.mock.calls[0];
    expect(query).toMatchObject({
      "gis.reviewedPreparation.fingerprint": preparationFingerprint,
      "gis.reviewedPreparation.draftVersion": 3,
      "gis.reviewedPreparation.sessionBindingHash": sessionBindingHash,
    });
  });
});
