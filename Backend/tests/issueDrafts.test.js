import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { User } from "../models/Users.js";
import { IssueDraft } from "../models/IssueDrafts.js";
import { Issue } from "../models/Issues.js";
import { createAuthenticatedSession } from "../services/authSession.service.js";
import { createIssueFromDraft } from "../modules/issueDrafts/finalize.js";
import { activeDraft, changeDraft, createGisSelectionFingerprint, getDraft, publicDraft, startDraft } from "../modules/issueDrafts/store.js";
import { setupMongoDbTestHooks } from "./setup/database.js";

setupMongoDbTestHooks();

const alice = "a".repeat(24);
const bob = "b".repeat(24);
const path = "/api/auth/gis/drafts";
const origin = "https://localhost:5177";
const sessionTokens = new Map();
vi.hoisted(() => {
  process.env.OBJECTIVE_DECISION_V2_ENABLED = "false";
  process.env.GIS_FRONTEND_URL = "https://localhost:5177";
  process.env.JWT_SECRET = "issue-draft-session-test-secret";
  process.env.JWT_REFRESH = "issue-draft-refresh-test-secret";
});
const { default: app } = await import("../app.js");
const signAs = (uid) => sessionTokens.get(uid);
const bearer = (uid) => `Bearer ${signAs(uid)}`;
const cookie = (uid) => `dssAccessToken=${signAs(uid)}`;

beforeEach(async () => {
  sessionTokens.clear();
  await User.collection.insertMany([alice, bob].map((id) => ({
    _id: new mongoose.Types.ObjectId(id),
    email: `${id}@example.invalid`,
    accountConfirm: true,
    authVersion: 0,
  })));
  for (const id of [alice, bob]) {
    const issued = await createAuthenticatedSession({
      userId: new mongoose.Types.ObjectId(id),
      role: "user",
      authVersion: 0,
    });
    sessionTokens.set(id, issued.accessToken);
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("private Issue drafts", () => {
  it("rejects objective decision input through the public creation API", async () => {
    const publicationId = "c7a39d4d-0f09-4e87-aac2-a67a1fd84625";
    const response = await request(app).post("/api/issues")
      .set("Authorization", bearer(alice))
      .send({ issueInfo: {
        inputContractVersion: 2, selectedModelId: "0123456789abcdef01234567",
        issueName: "Synthetic objective issue", issueDescription: "Isolated API check",
        addedExperts: ["expert@example.test"], expressionDomainConfig: null,
        alternatives: ["a", "b"].map((id, index) => ({ id, name: `Area ${id}`, gisSource: {
          provider: "cretevalley-gis", publicationId,
          geometryId: index ? "b27e810d-4fe5-4ad9-9348-9067f680f4f3" : "a27e810d-4fe5-4ad9-9348-9067f680f4f3",
        } })),
        criteria: [{ id: "area", name: "Area", type: "benefit", evaluationMode: "objective", children: [],
          gisSource: { provider: "cretevalley-gis", publicationId, criterionId: "geometry-area-ha" } }],
      } });
    expect(response.status, JSON.stringify(response.body)).toBe(400);
    expect(response.body.error.code).toBe("DECISION_INPUT_CONTRACT_DISABLED");
    expect(await Issue.countDocuments()).toBe(0);
  });

  it("keeps generated GIS selections current across ordinary wizard edits and prunes only removed GIS sources", async () => {
    const projectId = "a3000000-0000-0000-0000-000000000001";
    const geometryId = "a4000000-0000-0000-0000-000000000001";
    const gis = {
      step: 2,
      criteria: ["elevation-mean-m"],
      alternatives: [{ projectId, geometryId, publicationId: "a5000000-0000-0000-0000-000000000001", version: "f".repeat(64) }],
    };
    const wizard = {
      issueName: "Synthetic GIS draft",
      expressionDomainConfig: { mode: "global", globalDomainId: "physical-domain" },
      alternatives: [{ id: "gis-alt", name: "Area", gisSource: { provider: "cretevalley-gis", projectId, geometryId } }],
      criteria: [{ id: "gis-criterion", name: "Elevation", gisSource: { provider: "cretevalley-gis", criterionId: "elevation-mean-m" }, children: [] }],
    };
    const draft = await IssueDraft.create({
      owner: new mongoose.Types.ObjectId(alice), wizard, gis,
      lastGeneration: { version: 1, mode: "append", selectionFingerprint: createGisSelectionFingerprint(gis) },
    });

    const partialWizardSave = await changeDraft(draft._id, alice, draft.version, {
      wizard: { issueName: "Renamed synthetic draft" },
    });
    expect(partialWizardSave.wizard).toMatchObject({ issueName: "Renamed synthetic draft", alternatives: wizard.alternatives, criteria: wizard.criteria });
    expect(partialWizardSave.gis.alternatives).toHaveLength(1);
    const savedDomain = await changeDraft(partialWizardSave._id, alice, partialWizardSave.version, {
      wizard: { ...partialWizardSave.wizard, expressionDomainConfig: { mode: "global", globalDomainId: "different-domain" } },
    });
    expect(savedDomain.gis.alternatives).toHaveLength(1);
    expect(publicDraft(savedDomain, "session").generatedSelectionCurrent).toBe(true);

    const removed = await changeDraft(savedDomain._id, alice, savedDomain.version, {
      wizard: { ...wizard, alternatives: [], criteria: [] },
    });
    expect(removed.gis).toMatchObject({ step: 2, alternatives: [], criteria: [] });
    expect(publicDraft(removed, "session").generatedSelectionCurrent).toBe(false);
  });

  it("removes deleted GIS alternatives from solar cell references without changing the publications", async () => {
    const projectId = "a3000000-0000-0000-0000-000000000011";
    const geometryIds = [
      "a4000000-0000-0000-0000-000000000011",
      "a4000000-0000-0000-0000-000000000012",
      "a4000000-0000-0000-0000-000000000013",
    ];
    const solarId = "solar-irradiation-mean-pvgis6-sarah3-horizontal-2014-2024";
    const publicationId = "a5000000-0000-0000-0000-000000000011";
    const cellSources = geometryIds.map((geometryId, index) => ({
      criterionId: solarId,
      geometryId,
      projectId,
      publicationId,
      snapshotId: `snapshot-${index}`,
      compatibilitySha256: String(index).repeat(64),
    }));
    const wizard = {
      alternatives: geometryIds.map((geometryId, index) => ({
        id: `gis-alt-${index}`,
        name: `Area ${index + 1}`,
        gisSource: { provider: "cretevalley-gis", projectId, geometryId },
      })),
      criteria: [{
        id: "solar-criterion",
        name: "Solar irradiation",
        children: [],
        gisSource: {
          provider: "cretevalley-gis",
          criterionId: solarId,
          publicationId,
          publicationIds: [publicationId],
          cellSources,
        },
      }],
    };
    const gis = {
      step: 2,
      criteria: [solarId],
      alternatives: geometryIds.map((geometryId) => ({ projectId, geometryId, publicationId, version: "f".repeat(64) })),
    };
    const draft = await IssueDraft.create({ owner: new mongoose.Types.ObjectId(alice), wizard, gis });

    const remaining = await changeDraft(draft._id, alice, draft.version, {
      wizard: {
        ...wizard,
        alternatives: wizard.alternatives.filter((item) => item.gisSource.geometryId !== geometryIds[1]),
      },
    });

    expect(remaining.gis.alternatives.map((item) => item.geometryId)).toEqual([geometryIds[0], geometryIds[2]]);
    expect(remaining.wizard.criteria[0].gisSource.cellSources).toEqual([cellSources[0], cellSources[2]]);
    expect(remaining.wizard.criteria[0].gisSource).toMatchObject({ publicationId, publicationIds: [publicationId] });
    expect(remaining.gis.criteria).toEqual([solarId]);
  });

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

  it("returns server-verified published GIS values to DSS and rejects the GIS-only session", async () => {
    const publicationIds = ["a5000000-0000-0000-0000-000000000001", "b5000000-0000-0000-0000-000000000001"];
    const geometryIds = ["a4000000-0000-0000-0000-000000000001", "a4000000-0000-0000-0000-000000000002"];
    const criterionId = "elevation-mean-m";
    const publications = new Map(publicationIds.map((publicationId, index) => [publicationId, {
      id: publicationId,
      criteria: [{ id: criterionId, name: "Mean elevation", unit: "m", definition_version: "1.0", method: "analysis" }],
      comparison: { alternatives: [{
        geometry_id: geometryIds[index],
        cells: [{ criterion_id: criterionId, value: index === 0 ? 823.5 : 910.25, status: "available", unit: "m" }],
      }] },
    }]));
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("GIS_INTEGRATION_ENABLED", "true");
    vi.stubEnv("GIS_SERVICE_URL", "http://gis.test");
    vi.stubEnv("GIS_SERVICE_TOKEN", "c".repeat(64));
    vi.stubGlobal("fetch", vi.fn(async (url) => {
      const publicationId = String(url).split("/").at(-1);
      return Response.json(publications.get(publicationId));
    }));

    const initial = await startDraft(alice);
    const gisAlternatives = geometryIds.map((geometryId, index) => ({
      id: `gis-alt-${index}`,
      name: `Area ${index + 1}`,
      gisSource: {
        provider: "cretevalley-gis",
          publicationId: publicationIds[index],
          publicationIds: [publicationIds[index]],
        geometryId,
        criterionValues: [{ criterionId, status: "available", value: 999999 }],
      },
    }));
    const saved = await changeDraft(initial._id, alice, initial.version, {
      wizard: {
        alternatives: gisAlternatives,
        criteria: [{ id: "stable-gis-criterion", name: "Mean elevation", gisSource: {
          provider: "cretevalley-gis", publicationId: publicationIds[0], publicationIds, criterionId,
        }, children: [] }],
      },
    });

    const response = await request(app).get(`${path}/${saved._id}/objective-values`).set("Authorization", bearer(alice));
    expect(response.status).toBe(200);
    expect(response.body.data.draftVersion).toBe(saved.version);
    expect(response.body.data.criteria[0]).toMatchObject({
      criterionId: "stable-gis-criterion",
      unit: "m",
      values: [
        { alternativeId: "gis-alt-0", value: 823.5, status: "available", unit: "m", evaluationEligible: true },
        { alternativeId: "gis-alt-1", value: 910.25, status: "available", unit: "m", evaluationEligible: true },
      ],
    });
    expect(JSON.stringify(response.body)).not.toContain("999999");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect((await request(app).get(`${path}/${saved._id}/objective-values`).set("Cookie", cookie(alice))).status).toBe(403);
  });

  it("stores an exact preparation at the current draft version and binds it to the reviewing session", async () => {
    vi.stubEnv("GIS_SERVICE_URL", "http://gis.test");
    vi.stubEnv("GIS_SERVICE_TOKEN", "c".repeat(64));
    const criterion = "solar-irradiation-mean-pvgis6-sarah3-horizontal-2014-2024";
    const projectId = "a3000000-0000-0000-0000-000000000001";
    const geometryId = "a4000000-0000-0000-0000-000000000001";
    const preview = {
      schema_version: "issue-preparation-preview-1.1.0",
      preparation_format_version: "issue-preparation-sha256-v2",
      preparation_fingerprint: "f".repeat(64),
      objective_policy_version: "objective-evaluation-policy-1.0.0",
      criteria: [criterion],
      solar_publication_eligibility: { state: "eligible", eligible: true, reasons: [] },
      objective_publication_eligibility: { state: "not_requested", eligible: true, reasons: [] },
      compatibility: { [criterion]: { state: "compatible", evaluation_eligible: true } },
      alternatives: [{
        projectId, geometryId, geometryRevision: 1,
        cells: [{
          criterion_id: criterion, status: "available", value: 0,
          evaluation_value: 0, evaluation_eligible: true,
        }],
      }],
    };
    const upstream = vi.fn(async (_url, options) => {
      expect(options.headers["X-GIS-Actor-User"]).toBe(alice);
      expect(JSON.parse(options.body)).toEqual({
        alternatives: [{ projectId, geometryId, version: "e".repeat(64) }],
        criteria: [criterion],
      });
      return Response.json(preview);
    });
    vi.stubGlobal("fetch", upstream);

    const opened = await request(app).post(`${path}/current`).set("Authorization", bearer(alice)).send({});
    const draftId = opened.body.data.id;
    const selected = await request(app).patch(`${path}/${draftId}`).set("Authorization", bearer(alice)).send({
      version: opened.body.data.version,
      operationId: randomUUID(),
      gis: {
        step: 2,
        alternatives: [{ projectId, geometryId, version: "e".repeat(64), name: "Solar fixture", type: "Polygon" }],
        criteria: [criterion],
      },
    });
    expect(selected.status).toBe(200);
    const reviewed = await request(app).post(`${path}/${draftId}/preparation/review`)
      .set("Authorization", bearer(alice)).send({ version: selected.body.data.version });
    expect(reviewed.status).toBe(200);
    expect(reviewed.body.data.draft).toMatchObject({ version: selected.body.data.version, preparationReviewed: true });
    expect(reviewed.body.data.preview.preparation_fingerprint).toBe("f".repeat(64));
    expect(upstream).toHaveBeenCalledTimes(1);

    const stored = await IssueDraft.findById(draftId).lean();
    expect(stored.version).toBe(selected.body.data.version);
    expect(stored.gis.reviewedPreparation).toMatchObject({
      state: "reviewed", draftVersion: selected.body.data.version,
      formatVersion: "issue-preparation-sha256-v2", fingerprint: "f".repeat(64),
    });
    const secondSession = await createAuthenticatedSession({
      userId: new mongoose.Types.ObjectId(alice), role: "user", authVersion: 0,
    });
    const otherSessionView = await request(app).get(`${path}/${draftId}`)
      .set("Authorization", `Bearer ${secondSession.accessToken}`);
    expect(otherSessionView.body.data.preparationReviewed).toBe(false);

    const changed = await request(app).patch(`${path}/${draftId}`).set("Authorization", bearer(alice)).send({
      version: selected.body.data.version,
      operationId: randomUUID(),
      gis: { ...selected.body.data.gis, criteria: ["geometry-area-ha", criterion] },
    });
    expect(changed.status).toBe(200);
    expect(changed.body.data.preparationReviewed).toBe(false);
    expect((await IssueDraft.findById(draftId).lean()).gis.reviewedPreparation).toBeUndefined();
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
