import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { User } from "../models/Users.js";
import { createIssueFromDraft } from "../modules/issueDrafts/finalize.js";
import { activeDraft, changeDraft, getDraft, startDraft } from "../modules/issueDrafts/store.js";
import { setupMongoDbTestHooks } from "./setup/database.js";

setupMongoDbTestHooks();

const alice = "a".repeat(24);
const bob = "b".repeat(24);
const path = "/api/auth/gis/drafts";
const origin = "http://localhost:5177";
vi.hoisted(() => { process.env.GIS_FRONTEND_URL = "http://localhost:5177"; });
const { default: app } = await import("../app.js");
const signAs = (uid) => jwt.sign({ uid, role: "user" }, process.env.JWT_SECRET);
const bearer = (uid) => `Bearer ${signAs(uid)}`;
const cookie = (uid) => `dssAccessToken=${signAs(uid)}`;

beforeEach(async () => {
  await User.collection.insertMany([alice, bob].map((id) => ({
    _id: new mongoose.Types.ObjectId(id),
    email: `${id}@example.invalid`,
    accountConfirm: true,
  })));
});

describe("private Issue drafts", () => {
  it("uses the same draft from DSS bearer and the GIS session, with CAS and retry", async () => {
    const initial = await request(app).post(`${path}/current`).set("Authorization", bearer(alice)).send({});
    expect(initial.status).toBe(200);
    const { id, version } = initial.body.data;
    const response = await request(app).get(`${path}/current`).set("Cookie", cookie(alice));
    expect(response.body.data.id).toBe(id);
    expect(response.headers["cache-control"]).toBe("no-store");
    const patch = { version, operationId: randomUUID(), wizard: { issueName: "Synthetic draft" } };
    expect((await request(app).patch(`${path}/${id}`).set("Cookie", cookie(alice)).send(patch)).status).toBe(403);
    expect((await request(app).patch(`${path}/${id}`).set("Authorization", bearer(bob)).send(patch)).status).toBe(404);
    const changed = await request(app).patch(`${path}/${id}`).set("Authorization", bearer(alice)).send(patch);
    expect(changed.body.data).toMatchObject({ version: version + 1, wizard: { issueName: "Synthetic draft" } });
    const gisPatch = { version: version + 1, operationId: randomUUID(), gis: { step: 1 } };
    expect((await request(app).patch(`${path}/${id}`).set("Cookie", cookie(alice)).set("Origin", origin).send(patch)).status).toBe(403);
    const gisEdit = await request(app).patch(`${path}/${id}`).set("Cookie", cookie(alice)).set("Origin", origin).send(gisPatch);
    expect(gisEdit.body.data).toMatchObject({ version: version + 2, gis: { step: 1 } });
    expect(gisEdit.body.data.wizard).toBeUndefined();
    expect((await request(app).patch(`${path}/${id}`).set("Authorization", bearer(alice)).send({ ...gisPatch })).body.data.version).toBe(version + 2);
    expect((await request(app).patch(`${path}/${id}`).set("Authorization", bearer(alice))
      .send({ ...patch, operationId: randomUUID(), wizard: { issueName: "Stale edit" } })).status).toBe(409);
    expect((await request(app).patch(`${path}/${id}`).set("Authorization", bearer(alice))
      .send({ ...patch, version: version + 2, wizard: { paramValues: { accessToken: "fixture" } } })).status).toBe(400);
    expect((await request(app).get(`${path}/${id}`).set("Authorization", bearer(bob))).status).toBe(404);
    expect((await request(app).delete(`${path}/${id}`).set("Authorization", bearer(alice)).send({ version: version + 2 })).status).toBe(200);
    expect(await activeDraft(alice)).toBeNull();
    expect((await getDraft(id, alice)).wizard).toEqual({});
  });

  it("does not replace an active draft on opening in another tab", async () => {
    const drafts = await Promise.all([startDraft(alice), startDraft(alice), startDraft(alice)]);
    expect(new Set(drafts.map((draft) => String(draft._id))).size).toBe(1);
    const other = await startDraft(bob);
    expect(other._id).not.toBe(drafts[0]._id);
  });

  it("consumes the exact version in the Issue transaction and returns the same result on replay", async () => {
    const initial = await startDraft(alice);
    const submission = { issueName: "Synthetic issue" };
    const draft = await changeDraft(initial._id, alice, initial.version, { submission });
    const issueId = new mongoose.Types.ObjectId();
    const failing = ({ finalizeDraft }) => mongoose.connection.transaction(async (session) => {
      await finalizeDraft.claim(session);
      throw new Error("synthetic transaction failure");
    });
    const request = { id: draft._id, owner: alice, version: draft.version };
    await expect(createIssueFromDraft({ ...request, run: failing })).rejects.toThrow("synthetic transaction failure");
    expect((await getDraft(draft._id, alice)).state).toBe("active");
    const run = vi.fn(({ finalizeDraft, issueInfo }) => mongoose.connection.transaction(async (session) => {
      expect(issueInfo).toEqual(submission);
      await finalizeDraft.claim(session);
      await finalizeDraft.complete(session, { issueId, issueName: submission.issueName });
      return { issueId: String(issueId), issueName: submission.issueName };
    }));
    await expect(createIssueFromDraft({ ...request, version: initial.version, run })).rejects.toMatchObject({ code: "DRAFT_CONFLICT" });
    expect(run).not.toHaveBeenCalled();
    const created = await createIssueFromDraft({ ...request, run });
    expect(created.issueId).toBe(String(issueId));
    expect(await createIssueFromDraft({ ...request, run })).toEqual(created);
    expect(run).toHaveBeenCalledTimes(1);
    expect(await activeDraft(alice)).toBeNull();
  });
});
