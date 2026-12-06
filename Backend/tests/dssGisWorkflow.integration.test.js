import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../app.js";
import { Issue } from "../models/Issues.js";
import { Notification } from "../models/Notifications.js";
import { Participation } from "../models/Participations.js";
import { setupMongoDbTestHooks } from "./setup/database.js";
import { createAuthenticatedSession } from "../services/authSession.service.js";
import { buildCreateIssueInfo, createConfirmedUser, createExpressionDomainFixture, createIssueModel } from "./setup/fixtures.js";

const gisBase = process.env.UX12_DISPOSABLE_GIS_URL;
const dssPort = Number(process.env.UX12_DISPOSABLE_DSS_PORT);
const enabled = Boolean(gisBase && dssPort);
const drafts = "/api/auth/gis/drafts";
const origin = process.env.GIS_FRONTEND_URL;
const sessionTokens = new Map();

function accessToken(user) {
  return sessionTokens.get(String(user._id));
}

async function gis(user, path, { method = "GET", data, headers = {} } = {}) {
  const response = await fetch(new URL(path, gisBase), {
    method,
    headers: {
      Origin: origin,
      Cookie: `dssAccessToken=${accessToken(user)}`,
      ...(data && { "Content-Type": "application/json" }),
      ...headers,
    },
    body: data && JSON.stringify(data),
  });
  return { status: response.status, headers: response.headers, body: await response.json().catch(() => null) };
}

async function requireGis(user, path, options, status) {
  const result = await gis(user, path, options);
  expect(result.status, JSON.stringify(result.body)).toBe(status);
  return result;
}

describe.skipIf(!enabled)("DSS–GIS over HTTP with isolated MongoDB and PostGIS", () => {
  setupMongoDbTestHooks();
  let listener;
  beforeAll(async () => {
    const target = new URL(gisBase);
    if (target.hostname !== "127.0.0.1" || !target.port || target.port === "7200"
      || process.env.GIS_SERVICE_URL !== gisBase || !process.env.GIS_SERVICE_TOKEN
      || process.env.DISABLE_OUTBOUND_EMAILS !== "true") {
      throw new Error("The integration test requires disposable loopback services and disabled mail.");
    }
    await new Promise((resolve, reject) => {
      listener = app.listen(dssPort, "127.0.0.1", resolve);
      listener.once("error", reject);
    });
  });
  afterAll(async () => {
    if (!listener) return;
    listener.closeAllConnections();
    await new Promise((resolve) => listener.close(resolve));
  });

  it("transfers both ways, freezes the exact Issue, and revokes expert access", async () => {
    const owner = await createConfirmedUser();
    const expert = await createConfirmedUser();
    const stranger = await createConfirmedUser();
    sessionTokens.clear();
    for (const user of [owner, expert, stranger]) {
      const session = await createAuthenticatedSession({
        userId: user._id,
        role: user.role ?? "user",
        authVersion: Number(user.authVersion ?? 0),
      });
      sessionTokens.set(String(user._id), session.accessToken);
    }
    const model = await createIssueModel({
      apiModelKey: "topsis",
      evaluationStructureKey: "alternativeCriteriaMatrix",
      supportedExpressionDomains: [{ typeKey: "numericContinuous", constraints: {} }],
    });
    const domain = await createExpressionDomainFixture({
      userId: owner._id,
      typeKey: "numericContinuous",
      definition: { min: 0, max: 4000 },
    });
    const dss = (method, path, actor = owner) => request(listener)[method](path).set("Authorization", `Bearer ${accessToken(actor)}`);
    const fromGis = (method, path, actor = owner) => request(listener)[method](path)
      .set("Cookie", `dssAccessToken=${accessToken(actor)}`).set("Origin", origin);
    const begin = await dss("post", `${drafts}/current`).send({}).expect(200);
    const draftId = begin.body.data.id;
    const manual = { id: randomUUID(), name: "Manual alternative", description: "" };
    const manualCriterion = { id: randomUUID(), name: "Manual criterion", type: "benefit", children: [] };
    const wizard = {
      draftVersion: 1,
      selectedModel: { _id: String(model._id), apiModelKey: model.apiModelKey, isMultiCriteria: true },
      alternatives: [manual],
      criteria: [manualCriterion],
      addedExperts: [expert.email],
    };
    const save = await dss("patch", `${drafts}/${draftId}`).send({
      version: begin.body.data.version, operationId: randomUUID(), wizard,
    }).expect(200);
    await fromGis("get", `${drafts}/${draftId}`, stranger).expect(404);
    expect((await fromGis("post", `${drafts}/current`).expect(200)).body.data.id).toBe(draftId);

    const polygon = (x) => ({ type: "Polygon", coordinates: [[[x, 35], [x + 0.01, 35], [x + 0.01, 35.01], [x, 35]]] });
    const projects = [];
    const geometries = [];
    for (const [index, name] of ["East", "West"].entries()) {
      const project = await requireGis(owner, "/api/projects", { method: "POST", data: { name } }, 201);
      projects.push(project);
      geometries.push(await requireGis(owner, `/api/projects/${project.body.id}/geometries`,
        { method: "POST", data: { name: "Parcel", geometry: polygon(24.6 + index * 0.03) } }, 201));
    }
    const solarCriterion = "solar-irradiation-mean-pvgis6-sarah3-horizontal-2014-2024";
    const solarProduct = "pvgis6.annual_irradiation.sarah3.horizontal.2014-2024";
    const savedSolar = [];
    for (const [index, geometry] of geometries.entries()) {
      const calculation = await requireGis(owner, "/api/solar/zonal-statistics", {
        method: "POST", data: { geometry: geometry.body.geometry, product_id: solarProduct },
      }, 200);
      const executionFingerprint = calculation.headers.get("x-solar-execution-fingerprint");
      expect(executionFingerprint).toMatch(/^[a-f0-9]{64}$/);
      const snapshot = await requireGis(owner,
        `/api/projects/${projects[index].body.id}/geometries/${geometry.body.id}/solar-analyses`, {
          method: "POST",
          data: {
            geometry_revision: geometry.body.geometry_revision,
            product_id: solarProduct,
            execution_fingerprint: executionFingerprint,
          },
        }, 201);
      expect(snapshot.body.result).toEqual(calculation.body);
      savedSolar.push(snapshot.body);
    }
    const firstProject = `/api/projects/${projects[0].body.id}`;
    const discardedPoint = await requireGis(owner, `${firstProject}/geometries`,
      { method: "POST", data: { name: "Discarded", geometry: { type: "Point", coordinates: [24.7, 35.1] } } }, 201);
    await requireGis(expert, `${firstProject}/geometries`, {}, 404);
    const reference = ({ body }) => ({
      projectId: body.project_id, geometryId: body.id, version: body.version, name: body.name, type: body.geometry.type,
    });
    const coverage = await requireGis(owner, "/api/issue-preparation/preview", {
      method: "POST",
      data: { alternatives: [discardedPoint, geometries[0]].map((item) => {
        const { name: _name, type: _type, ...ref } = reference(item);
        return ref;
      }), criteria: ["geometry-area-ha", "elevation-mean-m"] },
    }, 200);
    const pointCells = coverage.body.alternatives.find(({ geometryId }) => geometryId === discardedPoint.body.id).cells;
    expect(pointCells.every(({ value, status }) => value === null && status === "incompatible")).toBe(true);
    const areaCells = coverage.body.alternatives.find(({ geometryId }) => geometryId === geometries[0].body.id).cells;
    expect(areaCells).toEqual([
      expect.objectContaining({ unit: "ha", status: "available", value: expect.any(Number) }),
      expect.objectContaining({ unit: "m", status: "pending", value: null }),
    ]);
    const gisSelection = {
      step: 2, alternatives: [...geometries].reverse().map(reference),
      criteria: ["geometry-area-ha", "elevation-mean-m", solarCriterion],
    };
    const selection = await fromGis("patch", `${drafts}/${draftId}`).send({
      version: save.body.data.version, operationId: randomUUID(), gis: gisSelection,
    }).expect(200);
    expect((await fromGis("get", `${drafts}/${draftId}`).expect(200)).body.data.gis).toEqual(gisSelection);
    const exactReview = await fromGis("post", `${drafts}/${draftId}/preparation/review`)
      .send({ version: selection.body.data.version }).expect(200);
    expect(exactReview.body.data.draft.preparationReviewed).toBe(true);
    expect(exactReview.body.data.preview.criteria).toEqual(gisSelection.criteria);
    expect(exactReview.body.data.preview.solar_publication_eligibility).toMatchObject({ state: "eligible", eligible: true });
    const reviewedSolar = exactReview.body.data.preview.alternatives.flatMap(({ cells }) => cells)
      .filter((cell) => cell.criterion_id === solarCriterion);
    expect(reviewedSolar).toHaveLength(2);
    expect(reviewedSolar.every((cell) => cell.evaluation_eligible && cell.value === cell.evaluation_value)).toBe(true);
    expect(reviewedSolar.map((cell) => cell.evaluation_value).sort((a, b) => a - b))
      .toEqual(savedSolar.map(({ result }) => result.statistics.weighted_mean).sort((a, b) => a - b));
    const transfer = () => fromGis("post", `${drafts}/${draftId}/generate`).send({ version: selection.body.data.version, mode: "append" });
    const generated = await transfer();
    expect(generated.status, JSON.stringify(generated.body)).toBe(200);
    expect((await transfer().expect(200)).body.data).toEqual(generated.body.data);
    expect(generated.body.data.generatedSelectionCurrent).toBe(true);
    expect(await Issue.countDocuments()).toBe(0);
    expect(await Notification.countDocuments()).toBe(0);

    const result = (await dss("get", `${drafts}/${draftId}`).expect(200)).body.data;
    expect(result.wizard.alternatives.map(({ name }) => name)).toEqual(["Manual alternative", "Parcel", "Parcel (East)"]);
    expect(result.wizard.selectedModel).toEqual(wizard.selectedModel);
    expect(result.wizard.criteria).toHaveLength(4);
    const solarWizardCriterion = result.wizard.criteria.find((item) => item.gisSource?.criterionId === solarCriterion);
    expect(solarWizardCriterion).toBeDefined();
    expect(solarWizardCriterion.gisSource.cellSources).toHaveLength(2);
    expect(result.wizard.alternatives.filter(({ gisSource }) => gisSource?.provider === "cretevalley-gis")).toHaveLength(2);
    const independent = await requireGis(owner, `${firstProject}/objective-comparison/publications`, {}, 200);
    expect(independent.body.items).toEqual([]);

    const submission = buildCreateIssueInfo({
      selectedModelId: model._id,
      globalDomainId: domain._id,
      addedExperts: [expert.email],
      alternatives: result.wizard.alternatives,
      criteria: result.wizard.criteria,
    });
    const prepared = await dss("patch", `${drafts}/${draftId}`).send({
      version: result.version, operationId: randomUUID(), submission,
    }).expect(200);
    expect(prepared.body.data.generatedSelectionCurrent).toBe(false);
    const finish = () => dss("post", "/api/issues").send({ draftId, draftVersion: prepared.body.data.version });
    const created = await finish();
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect((await finish().expect(201)).body.data).toEqual(created.body.data);
    expect(await Issue.countDocuments()).toBe(1);
    expect(await Notification.countDocuments({ type: "invitation" })).toBe(1);
    const issueId = created.body.data.issueId;
    const issue = await Issue.findById(issueId).lean();
    const persistedSolar = issue.gisIntegration.criteria.find((item) => item.gisCriterionId === solarCriterion);
    expect(persistedSolar.values).toHaveLength(3);
    expect(persistedSolar.values.filter((item) => item.autoEvaluation)).toHaveLength(2);
    expect(persistedSolar.values.find((item) => !item.autoEvaluation)).toMatchObject({ alternative: expect.anything(), value: null });
    expect(persistedSolar.values.filter((item) => item.autoEvaluation).map((item) => item.value).sort((a, b) => a - b))
      .toEqual(savedSolar.map(({ result }) => result.statistics.weighted_mean).sort((a, b) => a - b));
    expect(persistedSolar.values.filter((item) => item.autoEvaluation).every((item) => item.provenance.rasterResolutionDegrees > 0)).toBe(true);
    expect(persistedSolar.values.filter((item) => item.autoEvaluation).every((item) => !Object.hasOwn(item.provenance, "resolutionM"))).toBe(true);
    const viewPath = `/api/dss/issues/${issueId}/alternatives`;
    const frozen = await requireGis(owner, viewPath, {}, 200);
    const snapshot = frozen.body;
    expect(snapshot.alternatives.map((item) => item.geometry)).toEqual([geometries[1].body.geometry, geometries[0].body.geometry]);
    expect(snapshot.criteria.find((item) => item.criterionId === "elevation-mean-m").values.every((item) => item.value === null)).toBe(true);
    expect(snapshot.criteria.find((item) => item.criterionId === "geometry-area-ha").values.every((item) => item.value > 0 && item.unit === "ha")).toBe(true);
    const frozenSolarDetails = await Promise.all(snapshot.alternatives.map(({ id }) =>
      requireGis(owner, `${viewPath}/${id}`, {}, 200)));
    const frozenSolarSnapshots = frozenSolarDetails.flatMap(({ body }) => body.solarAnalysisSnapshots);
    expect(frozenSolarSnapshots).toHaveLength(2);
    expect(frozenSolarSnapshots.map((item) => item.result.statistics.weighted_mean).sort((a, b) => a - b))
      .toEqual(savedSolar.map(({ result }) => result.statistics.weighted_mean).sort((a, b) => a - b));
    await requireGis(expert, viewPath, {}, 403);
    await requireGis(stranger, viewPath, {}, 403);
    const firstAlternative = `${viewPath}/${snapshot.alternatives[0].id}`;
    await Participation.updateOne({ issue: issueId, expert: expert._id }, { $set: { invitationStatus: "accepted" } });
    expect((await requireGis(expert, viewPath, {}, 200)).body).toEqual(snapshot);
    await requireGis(expert, firstAlternative, {}, 200);
    await requireGis(expert, `/api/objective-comparison-publications/${result.gis.alternatives[0].publicationId}`, {}, 404);
    await requireGis(owner, firstAlternative, { method: "PATCH", data: { name: "Changed" } }, 405);
    await Participation.deleteOne({ issue: issueId, expert: expert._id });
    await requireGis(expert, firstAlternative, {}, 403);
    await requireGis(expert, `${firstAlternative}/terrain-model`, { method: "POST" }, 403);

    for (const item of [geometries[0], discardedPoint]) {
      await requireGis(owner, `${firstProject}/geometries/${item.body.id}`,
        { method: "DELETE", headers: { "If-Match": item.headers.get("etag") } }, 204);
    }
    await requireGis(owner, firstProject, { method: "DELETE", headers: { "If-Match": projects[0].headers.get("etag") } }, 204);
    expect((await requireGis(owner, viewPath, {}, 200)).body).toEqual(snapshot);
    const deletedAlternativeIndex = snapshot.alternatives.findIndex((item) => item.geometryId === geometries[0].body.id);
    expect(deletedAlternativeIndex).toBeGreaterThanOrEqual(0);
    const frozenAfterDelete = await requireGis(owner, `${viewPath}/${snapshot.alternatives[deletedAlternativeIndex].id}`, {}, 200);
    expect(frozenAfterDelete.body.solarAnalysisSnapshots).toEqual(
      frozenSolarDetails[deletedAlternativeIndex].body.solarAnalysisSnapshots,
    );

    const newFromGis = (await fromGis("post", `${drafts}/current`).expect(200)).body.data;
    expect(newFromGis.id).not.toBe(draftId);
    expect((await dss("get", `${drafts}/${newFromGis.id}`).expect(200)).body.data.wizard.selectedModel.apiModelKey).toBe("topsis");
    const survivor = geometries[1];
    const survivingPath = `/api/projects/${survivor.body.project_id}/geometries/${survivor.body.id}`;
    const renamed = await requireGis(owner, survivingPath, {
      method: "PATCH", data: { name: "Renamed after publication" }, headers: { "If-Match": survivor.headers.get("etag") },
    }, 200);
    const standalone = await fromGis("patch", `${drafts}/${newFromGis.id}`).send({
      version: newFromGis.version, operationId: randomUUID(), gis: { step: 2, alternatives: [reference(survivor)], criteria: [] },
    }).expect(200);
    await fromGis("post", `${drafts}/${newFromGis.id}/generate`).send({
      version: standalone.body.data.version, mode: "append",
    }).expect(412);
    const fresh = await fromGis("patch", `${drafts}/${newFromGis.id}`).send({
      version: standalone.body.data.version, operationId: randomUUID(), gis: { step: 2, alternatives: [reference(renamed)], criteria: [] },
    }).expect(200);
    await fromGis("post", `${drafts}/${newFromGis.id}/generate`).send({
      version: fresh.body.data.version, mode: "append",
    }).expect(200);
    const standaloneWizard = (await dss("get", `${drafts}/${newFromGis.id}`).expect(200)).body.data.wizard;
    expect(standaloneWizard.alternatives[0].name).toBe("Renamed after publication");
    expect(standaloneWizard.criteria).toHaveLength(0);
    expect(await Issue.countDocuments()).toBe(1);
    expect((await requireGis(owner, viewPath, {}, 200)).body).toEqual(snapshot);
  }, 30_000);
});
