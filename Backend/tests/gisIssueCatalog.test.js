import { Types } from "mongoose";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../app.js";
import { ExitUserIssue } from "../models/ExitUserIssue.js";
import { Issue } from "../models/Issues.js";
import { Participation } from "../models/Participations.js";
import { User } from "../models/Users.js";
import { createAuthenticatedSession } from "../services/authSession.service.js";
import { setupMongoDbTestHooks } from "./setup/database.js";

setupMongoDbTestHooks();

const actor = new Types.ObjectId();
const other = new Types.ObjectId();
const ids = Object.fromEntries(["owned", "accepted", "pending", "declined", "foreign", "manual", "hidden"].map((key) => [key, new Types.ObjectId()]));
const gisServiceToken = "c".repeat(64);
let actorAccessToken = "";
const cookie = () => `dssAccessToken=${actorAccessToken}`;

beforeEach(async () => {
  vi.stubEnv("GIS_SERVICE_TOKEN", gisServiceToken);
  vi.stubEnv("JWT_SECRET", "gis-issue-catalog-access-secret");
  vi.stubEnv("JWT_REFRESH", "gis-issue-catalog-refresh-secret");
  await User.collection.insertOne({ _id: actor, email: "fixture@example.invalid", accountConfirm: true, authVersion: 0, role: "user" });
  actorAccessToken = (await createAuthenticatedSession({ userId: actor, role: "user", authVersion: 0 })).accessToken;
  await Issue.collection.insertMany(Object.entries(ids).map(([key, id]) => ({
    _id: id,
    name: `Synthetic ${key}`,
    ownerId: ["owned", "manual"].includes(key) ? actor : other,
    active: key !== "hidden" && key !== "accepted",
    updatedAt: new Date("2026-12-01T10:00Z"),
    ...(key !== "manual" && { gisIntegration: { alternatives: [{ geometryId: "synthetic" }] } }),
  })));
  await Participation.collection.insertMany(Object.entries({
    pending: "pending", declined: "declined", hidden: "accepted", accepted: "accepted",
  }).map(([key, invitationStatus]) => ({ issue: ids[key], expert: actor, invitationStatus })));
  await ExitUserIssue.collection.insertOne({ issue: ids.hidden, user: actor, hidden: true });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("DSS geographic Issue catalog", () => {
  it("returns the live account role and rejects unconfirmed or deleted synthetic accounts", async () => {
    const route = () => request(app).get(`/api/auth/gis/users/${actor}`)
      .set("X-GIS-Service-Token", gisServiceToken);
    expect((await route()).body.data).toEqual({ userId: String(actor), role: "user" });
    await User.updateOne({ _id: actor }, { $set: { role: "admin" } });
    expect((await route()).body.data.role).toBe("admin");
    await User.updateOne({ _id: actor }, { $set: { isDeleted: true } });
    expect((await route()).status).toBe(404);
    await User.updateOne({ _id: actor }, { $set: { isDeleted: false, accountConfirm: false } });
    expect((await route()).status).toBe(404);
  });

  it("lists only owned or accepted current geographic Issues and provides compact public metadata", async () => {
    const response = await request(app).get("/api/auth/gis/issues").set("Cookie", cookie());
    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.body.data.items).toEqual(expect.arrayContaining([
      { id: String(ids.owned), name: "Synthetic owned", role: "creator", status: "active", geometryCount: 1 },
      { id: String(ids.accepted), name: "Synthetic accepted", role: "expert", status: "finished", geometryCount: 1 },
    ]));
    expect(response.body.data.items).toHaveLength(2);
  });

  it("searches literally and removes a revoked expert's Issue", async () => {
    const route = () => request(app).get("/api/auth/gis/issues").set("Cookie", cookie());
    expect((await route().query({ q: "." })).body.data.items).toEqual([]);
    let response = await route().query({ q: "accepted", limit: 1 });
    expect(response.body.data.items).toHaveLength(1);
    await Participation.deleteOne({ issue: ids.accepted, expert: actor });
    response = await route().query({ q: "accepted" });
    expect(response.body.data.items).toEqual([]);
  });

  it("rechecks an expert's Issue permission on direct GIS context requests", async () => {
    const route = () => request(app).get(`/api/auth/gis/issues/${ids.accepted}/alternatives`)
      .set("X-GIS-Service-Token", gisServiceToken)
      .set("X-GIS-Actor-User", String(actor));
    expect((await route()).status).toBe(200);
    await Participation.deleteOne({ issue: ids.accepted, expert: actor });
    expect((await route()).status).toBe(403);
  });
});
