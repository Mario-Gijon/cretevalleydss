import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import app from "../app.js";

const jwtSecret = "gis-integration-test-secret";
const draftContextId = "b9b09a8c-c64f-4ec4-b179-2e605c87dc30";
const publicationId = "c7a39d4d-0f09-4e87-aac2-a67a1fd84625";
const geometryId = "a27e810d-4fe5-4ad9-9348-9067f680f4f3";

vi.mock("../middlewares/requireToken.js", async () => {
  const { default: jwtModule } = await vi.importActual("jsonwebtoken");
  return {
    requireToken: (req, res, next) => {
      try {
        const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
        const claims = jwtModule.verify(token, "gis-integration-test-secret");
        req.uid = claims.uid;
        req.role = claims.role ?? "user";
        return next();
      } catch {
        return res.status(401).json({ success: false, message: "Invalid token.", data: null });
      }
    },
  };
});

vi.mock("../middlewares/requireGisAccessCookie.js", async () => {
  const { default: jwtModule } = await vi.importActual("jsonwebtoken");
  return {
    requireGisAccessCookie: (req, res, next) => {
      try {
        const token = req.cookies?.dssAccessToken;
        const claims = jwtModule.verify(token, "gis-integration-test-secret");
        req.uid = claims.uid;
        req.role = claims.role ?? "user";
        return next();
      } catch {
        return res.status(401).json({ success: false, message: "DSS session is invalid.", data: null });
      }
    },
  };
});

const publishedDocument = () => ({
  id: publicationId,
  created_at: "2026-11-29T10:00:00Z",
  source: { project_id: "69f463e9-c3b9-4ce2-bfc9-7e392e27aeaa" },
  completeness: { partial: false },
  criteria: [{ id: "mean-elevation", name: "Mean elevation", unit: "m" }],
  comparison: {
    alternatives: [{
      geometry_id: geometryId,
      geometry_revision: 2,
      name: "Jaén Area",
      geometry_type: "Polygon",
      cells: [{ criterion_id: "mean-elevation", value: 823.5, unit: "m", status: "available" }],
    }],
  },
});

const tokenFor = (userId = "aaaaaaaaaaaaaaaaaaaaaaaa") => jwt.sign({ uid: userId, role: "user" }, jwtSecret);
const authed = (userId) => ({ Authorization: `Bearer ${tokenFor(userId)}` });
const start = async (userId = "aaaaaaaaaaaaaaaaaaaaaaaa") => {
  const response = await request(app).post("/api/gis-integration/start")
    .set(authed(userId)).send({ draftContextId });
  return { response, state: new URL(response.body.data.url).searchParams.get("dss_state") };
};

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("JWT_SECRET", jwtSecret);
  vi.stubEnv("GIS_INTEGRATION_ENABLED", "true");
  vi.stubEnv("GIS_FRONTEND_URL", "http://localhost:5177");
  vi.stubEnv("GIS_SERVICE_URL", "http://gis-backend:7200");
  vi.stubEnv("GIS_SERVICE_TOKEN", "b".repeat(64));
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(publishedDocument()), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("authenticated GIS handoff", () => {
  it("previews and confirms an immutable publication, then consumes the state", async () => {
    const { response: startResponse, state } = await start();
    expect(startResponse.status).toBe(201);
    expect(state).toMatch(/^[A-Za-z0-9_-]{32,128}$/);

    const preview = await request(app).post("/api/gis-integration/preview")
      .set(authed()).send({ state, draftContextId, publicationId });
    expect(preview.status).toBe(200);
    expect(preview.body.data.alternatives[0]).toMatchObject({
      geometryId,
      name: "Jaén Area",
      criteria: [{ criterionId: "mean-elevation", value: 823.5, unit: "m", status: "available" }],
    });
    expect(fetch).toHaveBeenLastCalledWith(
      `http://gis-backend:7200/api/objective-comparison-publications/${publicationId}`,
      expect.objectContaining({ headers: {
        Accept: "application/json",
        "X-GIS-Service-Token": "b".repeat(64),
        "X-GIS-Actor-User": "aaaaaaaaaaaaaaaaaaaaaaaa",
      } }),
    );

    const confirm = await request(app).post("/api/gis-integration/confirm")
      .set(authed()).send({ state, draftContextId, publicationId });
    expect(confirm.status).toBe(200);
    expect(confirm.body.data.alternatives).toHaveLength(1);

    const replay = await request(app).post("/api/gis-integration/preview")
      .set(authed()).send({ state, draftContextId, publicationId });
    expect(replay.status).toBe(410);
  });

  it("confirms the handoff only to the same cookie account without revealing the draft", async () => {
    const { state } = await start();
    const check = (uid, body = { state }) => {
      const probe = request(app).post("/api/auth/gis/handoff").send(body);
      return uid ? probe.set("Cookie", `dssAccessToken=${tokenFor(uid)}`) : probe;
    };
    expect((await check()).status).toBe(401);
    expect((await check("bbbbbbbbbbbbbbbbbbbbbbbb")).status).toBe(404);
    expect((await check("aaaaaaaaaaaaaaaaaaaaaaaa", { state: "unknown" })).status).toBe(404);
    const valid = await check("aaaaaaaaaaaaaaaaaaaaaaaa");
    expect(valid.status).toBe(204);
    expect(valid.headers["cache-control"]).toBe("no-store");
    expect(valid.text).toBe("");
  });

  it("binds the return to the authenticated user and the same browser draft", async () => {
    const { state } = await start();
    const wrongUser = await request(app).post("/api/gis-integration/preview")
      .set(authed("user-2")).send({ state, draftContextId, publicationId });
    expect(wrongUser.status).toBe(403);

    const wrongDraft = await request(app).post("/api/gis-integration/preview")
      .set(authed()).send({ state, draftContextId: "c1712d04-2b83-486c-a350-e810bb0eb871", publicationId });
    expect(wrongDraft.status).toBe(403);
  });

  it("cancels a handoff without reading a publication", async () => {
    const { state } = await start();
    const cancelled = await request(app).post("/api/gis-integration/cancel")
      .set(authed()).send({ state, draftContextId });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.cancelled).toBe(true);
    expect(fetch).not.toHaveBeenCalled();

    const replay = await request(app).post("/api/gis-integration/preview")
      .set(authed()).send({ state, draftContextId, publicationId });
    expect(replay.status).toBe(410);
  });

  it("requires preview before confirmation and reports unavailable or missing GIS data", async () => {
    const { state: unreviewed } = await start();
    const bypass = await request(app).post("/api/gis-integration/confirm")
      .set(authed()).send({ state: unreviewed, draftContextId, publicationId });
    expect(bypass.status).toBe(409);
    expect(bypass.body.error.code).toBe("PUBLICATION_NOT_PREVIEWED");

    const { state } = await start();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("not found", { status: 404 })));
    const missing = await request(app).post("/api/gis-integration/preview")
      .set(authed()).send({ state, draftContextId, publicationId });
    expect(missing.status).toBe(404);

    const { state: unavailableState } = await start();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("connection refused"); }));
    const unavailable = await request(app).post("/api/gis-integration/preview")
      .set(authed()).send({ state: unavailableState, draftContextId, publicationId });
    expect(unavailable.status).toBe(502);
  });

  it("keeps a development return context alive for an eight-hour work session", async () => {
    let now = 1_800_000_000_000;
    const dateNow = vi.spyOn(Date, "now").mockImplementation(() => now);
    const { state } = await start();
    now += 16 * 60 * 1000;
    const longSessionPreview = await request(app).post("/api/gis-integration/preview")
      .set(authed()).send({ state, draftContextId, publicationId });
    expect(longSessionPreview.status).toBe(200);

    now += 8 * 60 * 60 * 1000;
    const expired = await request(app).post("/api/gis-integration/preview")
      .set(authed()).send({ state, draftContextId, publicationId });
    expect(expired.status).toBe(410);
    dateNow.mockRestore();
  });

  it("limits publication data by response bytes instead of arbitrary row counts", async () => {
    const { state } = await start();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", {
      status: 200,
      headers: { "Content-Type": "application/json", "Content-Length": String(6 * 1024 * 1024 + 1) },
    })));
    const tooLarge = await request(app).post("/api/gis-integration/preview")
      .set(authed()).send({ state, draftContextId, publicationId });
    expect(tooLarge.status).toBe(502);
    expect(tooLarge.body.error.code).toBe("PUBLICATION_TOO_LARGE");
  });

  it("rejects invalid IDs and remains disabled when the feature flag is off", async () => {
    const noAuth = await request(app).post("/api/gis-integration/start").send({ draftContextId });
    expect(noAuth.status).toBe(401);

    const invalidId = await request(app).post("/api/gis-integration/start")
      .set(authed()).send({ draftContextId: "not-a-uuid" });
    expect(invalidId.status).toBe(400);

    vi.stubEnv("GIS_INTEGRATION_ENABLED", "false");
    const disabled = await request(app).post("/api/gis-integration/start")
      .set(authed()).send({ draftContextId });
    expect(disabled.status).toBe(404);

    vi.stubEnv("GIS_INTEGRATION_ENABLED", "true");
    vi.stubEnv("GIS_FRONTEND_URL", "http://example.com/");
    const invalidDestination = await request(app).post("/api/gis-integration/start")
      .set(authed()).send({ draftContextId });
    expect(invalidDestination.status).toBe(503);
  });

  it("allows explicit production handoffs to the HTTPS GIS subpath", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("GIS_INTEGRATION_ENABLED", "true");
    vi.stubEnv("GIS_FRONTEND_URL", "https://cretevalleydss.ujaen.es/gis/");
    const { response, state } = await start();
    expect(response.status).toBe(201);
    expect(response.body.data.url).toBe(`https://cretevalleydss.ujaen.es/gis/?dss_state=${state}`);
  });
});
