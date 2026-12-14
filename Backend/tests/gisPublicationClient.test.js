import { afterEach, describe, expect, it, vi } from "vitest";
import {
  previewPreparedGisSelection, publishPreparedGisSelection,
} from "../modules/gisIntegration/gisPublicationClient.js";

const draftId = "a7000000-0000-0000-0000-000000000001";
const projectId = "a3000000-0000-0000-0000-000000000001";
const geometryId = "a4000000-0000-0000-0000-000000000001";
const criterion = "solar-irradiation-mean-pvgis6-sarah3-horizontal-2014-2024";
const fingerprint = "f".repeat(64);
const owner = "a".repeat(24);

function makeDraft() {
  return {
    _id: draftId,
    version: 3,
    gis: {
      step: 2,
      alternatives: [{ projectId, geometryId, version: "e".repeat(64) }],
      criteria: [criterion],
      reviewedPreparation: {
        state: "reviewed", draftVersion: 3,
        formatVersion: "issue-preparation-sha256-v2", fingerprint,
      },
    },
  };
}

describe("authenticated GIS preparation client", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  function configure() {
    vi.stubEnv("GIS_SERVICE_URL", "http://gis.test");
    vi.stubEnv("GIS_SERVICE_TOKEN", "c".repeat(64));
  }

  it("sends the exact draft version, ordered selection, and reviewed fingerprint", async () => {
    configure();
    const fetch = vi.fn(async () => new Response(JSON.stringify({
      detail: { code: "preparation_changed", message: "Internal database details must not be shown", reasons: [{ secret: "hidden" }] },
    }), { status: 409, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetch);
    await expect(publishPreparedGisSelection(makeDraft(), owner, fingerprint)).rejects.toMatchObject({
      status: 409, code: "GIS_PREPARATION_CHANGED",
      message: "La preparación GIS cambió desde la última revisión. Actualiza el preview y revísalo de nuevo.",
    });
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe("http://gis.test/api/issue-preparation/publications");
    expect(options.headers["X-GIS-Actor-User"]).toBe(owner);
    expect(JSON.parse(options.body)).toEqual({
      draftId, draftVersion: 3,
      alternatives: [{ projectId, geometryId, version: "e".repeat(64) }],
      criteria: [criterion], preparationFingerprint: fingerprint,
    });
  });

  it.each([
    [412, "geometry_changed", "GIS_GEOMETRY_CHANGED"],
    [422, "solar_criteria_not_publishable", "GIS_SOLAR_NOT_PUBLISHABLE"],
  ])("maps structured HTTP %s errors without leaking upstream detail", async (status, code, publicCode) => {
    configure();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      detail: { code, message: "private SQL and filesystem path", reasons: ["internal"] },
    }), { status, headers: { "content-type": "application/json" } })));
    await expect(publishPreparedGisSelection(makeDraft(), owner, fingerprint)).rejects.toMatchObject({ status, code: publicCode });
  });

  it("retries a lost response with the identical frozen request body", async () => {
    configure();
    const bodies = [];
    const fetch = vi.fn(async (_url, options) => {
      bodies.push(options.body);
      throw new TypeError("synthetic response lost");
    });
    vi.stubGlobal("fetch", fetch);
    const draft = makeDraft();
    await expect(publishPreparedGisSelection(draft, owner, fingerprint)).rejects.toThrow("synthetic response lost");
    await expect(publishPreparedGisSelection(draft, owner, fingerprint)).rejects.toThrow("synthetic response lost");
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toBe(bodies[0]);
    expect(draft.gis.reviewedPreparation.fingerprint).toBe(fingerprint);
  });

  it("requires the exact reviewed identity from the caller", async () => {
    configure();
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(publishPreparedGisSelection(makeDraft(), owner)).rejects.toMatchObject({ status: 409 });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("accepts the current GIS 1.1 publication contract for traditional criteria", async () => {
    configure();
    const publicationId = "a5000000-0000-0000-0000-000000000001";
    const publication = {
      id: publicationId,
      publication_schema_version: "objective-comparison-publication-1.1",
      source: { project_id: projectId, project_name: "Synthetic project" },
      criteria: [{ id: "geometry-area-ha", name: "Area", unit: "ha" }],
      comparison: { alternatives: [{
        geometry_id: geometryId, name: "Parcel", geometry_type: "Polygon", geometry_revision: 1,
        geometry_fingerprint: "d".repeat(64),
      }] },
    };
    const fetch = vi.fn(async (url) => url.endsWith("/issue-preparation/publications")
      ? Response.json({ publications: [{ id: publicationId }] })
      : Response.json(publication));
    vi.stubGlobal("fetch", fetch);
    const draft = {
      _id: draftId, version: 3,
      gis: {
        alternatives: [{ projectId, geometryId, version: "e".repeat(64) }],
        criteria: ["geometry-area-ha"],
        reviewedPreparation: {
          state: "reviewed", draftVersion: 3,
          formatVersion: "issue-preparation-sha256-v2", fingerprint,
        },
      },
    };

    await expect(publishPreparedGisSelection(draft, owner, fingerprint)).resolves.toEqual([
      expect.objectContaining({
        publicationSchemaVersion: "objective-comparison-publication-1.1",
        projectId,
        alternatives: [expect.objectContaining({ geometryId, name: "Parcel" })],
      }),
    ]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("does not accept the GIS 1.1 publication contract for solar criteria", async () => {
    configure();
    const publicationId = "a5000000-0000-0000-0000-000000000002";
    const publication = {
      id: publicationId,
      publication_schema_version: "objective-comparison-publication-1.1",
      source: { project_id: projectId },
      criteria: [{ id: criterion, name: "Solar irradiation", unit: "kWh/m²/year" }],
      comparison: { alternatives: [{ geometry_id: geometryId, name: "Parcel" }] },
    };
    vi.stubGlobal("fetch", vi.fn(async (url) => url.endsWith("/issue-preparation/publications")
      ? Response.json({ publications: [{ id: publicationId }] })
      : Response.json(publication)));

    await expect(publishPreparedGisSelection(makeDraft(), owner, fingerprint)).rejects.toMatchObject({
      code: "GIS_SOLAR_PUBLICATION_INVALID",
    });
  });

  it("requests an exact server preview using only the persisted selection", async () => {
    configure();
    const response = {
      schema_version: "issue-preparation-preview-1.1.0",
      preparation_format_version: "issue-preparation-sha256-v2",
      preparation_fingerprint: fingerprint,
      objective_policy_version: "objective-evaluation-policy-1.0.0",
      alternatives: [{ projectId, geometryId }], criteria: [criterion],
    };
    const fetch = vi.fn(async (_url, options) => {
      expect(JSON.parse(options.body)).toEqual({ alternatives: [{ projectId, geometryId, version: "e".repeat(64) }], criteria: [criterion] });
      return Response.json(response);
    });
    vi.stubGlobal("fetch", fetch);
    await expect(previewPreparedGisSelection(makeDraft(), owner)).resolves.toEqual(response);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe("http://gis.test/api/issue-preparation/preview");
  });
});
