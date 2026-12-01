import jwt from "jsonwebtoken";
import { Types } from "mongoose";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../app.js";
import { ExitUserIssue } from "../models/ExitUserIssue.js";
import { Issue } from "../models/Issues.js";
import { Participation } from "../models/Participations.js";
import { User } from "../models/Users.js";
import { setupMongoDbTestHooks } from "./setup/database.js";

setupMongoDbTestHooks();

const actor = new Types.ObjectId();
const other = new Types.ObjectId();
const ids = Object.fromEntries(["owned", "accepted", "pending", "declined", "foreign", "manual", "hidden"].map((key) => [key, new Types.ObjectId()]));
const cookie = () => `dssAccessToken=${jwt.sign({ uid: String(actor), role: "user" }, process.env.JWT_SECRET)}`;

beforeEach(async () => {
  await User.collection.insertOne({ _id: actor, email: "fixture@example.invalid", accountConfirm: true });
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

describe("DSS geographic Issue catalog", () => {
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
});
