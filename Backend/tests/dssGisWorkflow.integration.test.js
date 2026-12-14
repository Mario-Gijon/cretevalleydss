import { writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../app.js";
import { Issue } from "../models/Issues.js";
import { Alternative } from "../models/Alternatives.js";
import { Criterion } from "../models/Criteria.js";
import { IssueStageResult } from "../models/IssueStageResults.js";
import { IssueDraft } from "../models/IssueDrafts.js";
import { Notification } from "../models/Notifications.js";
import { Participation } from "../models/Participations.js";
import { fetchModelManifest } from "../services/modelApi/modelManifestClient.js";
import { buildTechnicalPayload } from "../services/modelApi/modelManifest.mapper.js";
import { setupMongoDbTestHooks } from "./setup/database.js";
import { createAuthenticatedSession } from "../services/authSession.service.js";
import { buildCreateIssueInfo, createConfirmedUser, createExpressionDomainFixture, createIssueModel } from "./setup/fixtures.js";

const gisBase = process.env.UX12_DISPOSABLE_GIS_URL;
const dssPort = Number(process.env.UX12_DISPOSABLE_DSS_PORT);
const decisionModelsBase = process.env.UX12_DISPOSABLE_DECISION_MODELS_URL;
const fix04aInternalEnabled = process.env.FIX04A_E2E_INTERNAL === "true"
  && process.env.FIX04A_E2E_PROJECT === "cretevalley-fix04a"
  && process.env.E2E_ISOLATED_STACK === "true"
  && process.env.MONGODB_URI === "mongodb://mongo-e2e:27017/?replicaSet=rs0"
  && process.env.MONGODB_DB_NAME === "cretevalley_e2e";
const enabled = Boolean(gisBase && dssPort);
const drafts = "/api/auth/gis/drafts";
const origin = process.env.GIS_FRONTEND_URL;
const sessionTokens = new Map();

function independentArasReference(matrix, weights, directions) {
  const transformed = matrix.map((row) => [...row]);
  const ideal = directions.map((direction, column) => {
    const values = matrix.map((row) => row[column]);
    if (direction === "min") {
      const minimum = Math.min(...values);
      if (minimum <= 0) throw new Error("ARAS cost reference requires positive values.");
      transformed.forEach((row) => { row[column] = 1 / row[column]; });
      return 1 / minimum;
    }
    return Math.max(...values);
  });
  const denominators = ideal.map((value, column) =>
    value + transformed.reduce((sum, row) => sum + row[column], 0));
  const weightedIdeal = ideal.map((value, column) => value / denominators[column] * weights[column]);
  const referenceScore = weightedIdeal.reduce((sum, value) => sum + value, 0);
  const weightedNormalizedMatrix = transformed.map((row) => row.map((value, column) =>
    value / denominators[column] * weights[column]));
  const scores = weightedNormalizedMatrix.map((row) =>
    row.reduce((sum, value) => sum + value, 0) / referenceScore);
  return { scores, weightedNormalizedMatrix, weightedIdeal, referenceScore };
}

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

async function saveTerrainAnalysis(owner, projectId, geometry) {
  const base = `/api/projects/${projectId}/geometries/${geometry.body.id}`;
  const started = await gis(owner, `${base}/analysis/jobs`, {
    method: "POST",
    data: { geometry_revision: geometry.body.geometry_revision },
  });
  expect([200, 202], JSON.stringify(started.body)).toContain(started.status);
  const analysisId = started.body.analysis_id;
  const deadline = Date.now() + 240_000;
  let status = started.body;
  while (status.status !== "completed" && Date.now() < deadline) {
    if (status.status === "failed") throw new Error(`Copernicus terrain analysis failed: ${JSON.stringify(status.error)}`);
    await new Promise((resolve) => setTimeout(resolve, 750));
    status = (await requireGis(owner, `/api/analysis/jobs/${analysisId}`, {}, 200)).body;
  }
  expect(status.status, JSON.stringify(status)).toBe("completed");
  const result = await requireGis(owner, `/api/analysis/jobs/${analysisId}/result`, {}, 200);
  expect(result.body.geometry).toEqual(geometry.body.geometry);
  expect(result.body.execution_fingerprint).toMatch(/^[a-f0-9]{64}$/);
  const saved = await requireGis(owner, `${base}/analyses`, {
    method: "POST",
    data: {
      analysis_id: analysisId,
      geometry_revision: geometry.body.geometry_revision,
      execution_fingerprint: result.body.execution_fingerprint,
    },
  }, 201);
  expect(saved.body.analysis_schema_version).toContain("horn-terrain-derivatives-4-buffered-vrt");
  expect(saved.body.analysis_schema_version).toContain("copernicus-glo30-horn-buffered-vrt-2px-v2");
  expect(saved.body.analysis_algorithm_version).toContain("preparation:copernicus-glo30-horn-buffered-vrt-2px-v2");
  const recovered = await requireGis(owner, `${base}/analyses/${saved.body.id}`, {}, 200);
  expect(recovered.body).toEqual(saved.body);
  return { analysisId, result: result.body, snapshot: saved.body };
}

describe.skipIf(!enabled)("DSS–GIS over HTTP with isolated MongoDB and PostGIS", () => {
  setupMongoDbTestHooks();
  let listener;
  beforeAll(async () => {
    const target = new URL(gisBase);
    const modelTarget = decisionModelsBase ? new URL(decisionModelsBase) : null;
    const loopbackServices = target.hostname === "127.0.0.1" && Boolean(target.port) && target.port !== "7200"
      && modelTarget?.hostname === "127.0.0.1";
    const fix04aInternalServices = fix04aInternalEnabled
      && gisBase === "http://gis-backend-e2e:7200"
      && decisionModelsBase === "http://decision-models-service-e2e:7000"
      && process.env.MONGODB_DB_NAME === "cretevalley_e2e";
    if ((!loopbackServices && !fix04aInternalServices)
      || process.env.GIS_SERVICE_URL !== gisBase || !process.env.GIS_SERVICE_TOKEN
      || process.env.DISABLE_OUTBOUND_EMAILS !== "true"
      || !decisionModelsBase || process.env.DECISION_MODELS_SERVICE_BASE_URL !== decisionModelsBase) {
      throw new Error("The integration test requires the existing disposable loopback setup or the explicitly isolated FIX.04A stack, plus disabled mail.");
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
    const c6Evidence = {};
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
      apiEndpoint: { method: "POST", path: "/topsis" },
      evaluationStructureKey: "alternativeCriteriaMatrix",
      supportsCreatorCriteriaWeighting: true,
      usesCriteriaWeights: true,
      usesCriterionTypes: true,
      supportedExpressionDomains: [{ typeKey: "numericContinuous", constraints: {} }],
    });
    const domain = await createExpressionDomainFixture({
      userId: owner._id,
      typeKey: "numericContinuous",
      definition: { min: 0, max: 5000 },
    });
    const expertScale = await createExpressionDomainFixture({
      userId: owner._id,
      typeKey: "numericContinuous",
      definition: { min: 0, max: 1 },
    });
    const dss = (method, path, actor = owner) => request(listener)[method](path).set("Authorization", `Bearer ${accessToken(actor)}`);
    const fromGis = (method, path, actor = owner) => request(listener)[method](path)
      .set("Cookie", `dssAccessToken=${accessToken(actor)}`).set("Origin", origin);
    const solarCatalog = await requireGis(owner, "/api/solar/products", {}, 200);
    expect(solarCatalog.body.products.length).toBeGreaterThan(0);
    const preparationCatalog = await requireGis(owner, "/api/issue-preparation/catalog", {}, 200);
    expect(preparationCatalog.body.solar_catalog_version).toBeTruthy();
    expect(preparationCatalog.body.criteria.filter(({ category }) => category === "solar").map(({ id }) => id).sort())
      .toEqual([
        "solar-irradiation-mean-pvgis6-era5-horizontal-2014-2024",
        "solar-irradiation-mean-pvgis6-era5-optimal-2014-2024",
        "solar-irradiation-mean-pvgis6-sarah3-horizontal-2014-2024",
        "solar-irradiation-mean-pvgis6-sarah3-optimal-2014-2024",
      ]);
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

    // Keep the synthetic area inside the installed N35 Copernicus tile. The
    // former 35° boundary touched the absent N34 tile and correctly failed
    // when the isolated stack had downloads disabled.
    const polygon = (x) => ({ type: "Polygon", coordinates: [[[x, 35.195], [x + 0.01, 35.195], [x + 0.01, 35.205], [x, 35.205], [x, 35.195]]] });
    const projects = [];
    for (const name of ["East", "West"]) {
      const project = await requireGis(owner, "/api/projects", { method: "POST", data: { name } }, 201);
      projects.push(project);
    }
    const geometries = [];
    const geometryProjectIndexes = [0, 1, 1];
    for (const [index, projectIndex] of geometryProjectIndexes.entries()) {
      const sourceGeometry = index === 2
        ? { type: "Polygon", coordinates: [[[25.135179227346937, 35.335899159052205], [25.135279227346937, 35.335899159052205], [25.135279227346937, 35.335999159052205], [25.135179227346937, 35.335999159052205], [25.135179227346937, 35.335899159052205]]] }
        : polygon(24.6 + index * 0.03);
      const operation = index === 1
        ? await requireGis(owner, "/api/geometry/buffer", {
          method: "POST", data: { geometry: sourceGeometry, distance_m: 100 },
        }, 200)
        : null;
      const savedGeometry = operation?.body.geometry ?? sourceGeometry;
      if (operation) {
        expect(operation.body.result_status).toBe("success");
        c6Evidence.geometryOperation = {
          operation: "outward buffer",
          distanceM: 100,
          inputType: sourceGeometry.type,
          outputType: operation.body.result_geometry_type,
        };
      }
      geometries.push(await requireGis(owner, `/api/projects/${projects[projectIndex].body.id}/geometries`, {
        method: "POST", data: {
          name: ["Parcel East", "Parcel West", "Area 6 single sample"][index],
          geometry: savedGeometry,
        },
      }, 201));
    }
    const terrainSnapshots = [];
    for (const geometry of geometries) {
      terrainSnapshots.push(await saveTerrainAnalysis(owner, geometry.body.project_id, geometry));
    }
    const unavailableGeometry = await requireGis(owner, `/api/projects/${projects[0].body.id}/geometries`, {
      method: "POST",
      data: {
        name: "Unselected missing-source control",
        geometry: { type: "Polygon", coordinates: [[[10, 0], [10.001, 0], [10.001, 0.001], [10, 0.001], [10, 0]]] },
      },
    }, 201);
    const unavailableStarted = await gis(owner,
      `/api/projects/${projects[0].body.id}/geometries/${unavailableGeometry.body.id}/analysis/jobs`, {
        method: "POST", data: { geometry_revision: unavailableGeometry.body.geometry_revision },
      });
    expect([200, 202], JSON.stringify(unavailableStarted.body)).toContain(unavailableStarted.status);
    let unavailableStatus = unavailableStarted.body;
    const unavailableDeadline = Date.now() + 30_000;
    while (unavailableStatus.status !== "failed" && unavailableStatus.status !== "completed" && Date.now() < unavailableDeadline) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      unavailableStatus = (await requireGis(owner,
        `/api/analysis/jobs/${unavailableStarted.body.analysis_id}`, {}, 200)).body;
    }
    expect(unavailableStatus.status, JSON.stringify(unavailableStatus)).toBe("failed");
    expect(unavailableStatus.error).toMatchObject({ code: "terrain_preparation_failed" });
    const unavailableSnapshots = await requireGis(owner,
      `/api/projects/${projects[0].body.id}/geometries/${unavailableGeometry.body.id}/analyses`, {}, 200);
    expect(unavailableSnapshots.body.items).toHaveLength(0);
    c6Evidence.unselectedAnalysisFailure = {
      geometryId: unavailableGeometry.body.id,
      analysisId: unavailableStarted.body.analysis_id,
      status: unavailableStatus.status,
      selected: false,
      error: unavailableStatus.error,
      persistedAnalysisCount: unavailableSnapshots.body.items.length,
    };
    const solarCriterion = "solar-irradiation-mean-pvgis6-sarah3-horizontal-2014-2024";
    const solarProduct = "pvgis6.annual_irradiation.sarah3.horizontal.2014-2024";
    const secondSolarCriterion = "solar-irradiation-mean-pvgis6-sarah3-optimal-2014-2024";
    const secondSolarProduct = "pvgis6.annual_irradiation.sarah3.optimal_surface_tilt.2014-2024";
    const savedSolar = [];
    for (const [index, geometry] of geometries.entries()) {
      const calculation = await requireGis(owner, "/api/solar/zonal-statistics", {
        method: "POST", data: { geometry: geometry.body.geometry, product_id: solarProduct },
      }, 200);
      const executionFingerprint = calculation.headers.get("x-solar-execution-fingerprint");
      expect(executionFingerprint).toMatch(/^[a-f0-9]{64}$/);
      const snapshot = await requireGis(owner,
        `/api/projects/${projects[geometryProjectIndexes[index]].body.id}/geometries/${geometry.body.id}/solar-analyses`, {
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
      }), criteria: ["geometry-area-ha", "elevation-mean-m", "slope-mean-percent"] },
    }, 200);
    const pointCells = coverage.body.alternatives.find(({ geometryId }) => geometryId === discardedPoint.body.id).cells;
    expect(pointCells.every(({ value, status }) => value === null && status === "incompatible")).toBe(true);
    const areaCells = coverage.body.alternatives.find(({ geometryId }) => geometryId === geometries[0].body.id).cells;
    expect(areaCells).toHaveLength(3);
    expect(areaCells.find(({ criterion_id }) => criterion_id === "geometry-area-ha"))
      .toEqual(expect.objectContaining({ unit: "ha", status: "available", value: expect.any(Number) }));
    expect(areaCells.find(({ criterion_id }) => criterion_id === "elevation-mean-m"))
      .toEqual(expect.objectContaining({ unit: "m", status: "available", value: expect.any(Number) }));
    expect(areaCells.find(({ criterion_id }) => criterion_id === "slope-mean-percent"))
      .toEqual(expect.objectContaining({ unit: "%", status: "available", value: expect.any(Number) }));
    const traditionalSelection = {
      step: 2, alternatives: [...geometries].reverse().map(reference),
      criteria: ["geometry-area-ha", "elevation-mean-m", "slope-mean-percent"],
    };
    const selection = await fromGis("patch", `${drafts}/${draftId}`).send({
      version: save.body.data.version, operationId: randomUUID(), gis: traditionalSelection,
    }).expect(200);
    expect((await fromGis("get", `${drafts}/${draftId}`).expect(200)).body.data.gis).toEqual(traditionalSelection);
    const traditionalReview = await fromGis("post", `${drafts}/${draftId}/preparation/review`)
      .send({ version: selection.body.data.version }).expect(200);
    expect(traditionalReview.body.data.preview.objective_publication_eligibility)
      .toMatchObject({ state: "eligible", eligible: true });
    const traditionalGenerated = await fromGis("post", `${drafts}/${draftId}/generate`).send({
      version: selection.body.data.version, mode: "append",
      preparationFingerprint: traditionalReview.body.data.preview.preparation_fingerprint,
    });
    expect(traditionalGenerated.status, JSON.stringify(traditionalGenerated.body)).toBe(200);
    expect(traditionalGenerated.body.data.gis.criteria).toEqual(traditionalSelection.criteria);
    expect(traditionalGenerated.body.data.gis.alternatives).toHaveLength(3);

    const gisSelection = { ...traditionalSelection, criteria: [...traditionalSelection.criteria, solarCriterion] };
    const solarSelection = await fromGis("patch", `${drafts}/${draftId}`).send({
      version: traditionalGenerated.body.data.version, operationId: randomUUID(), gis: gisSelection,
    }).expect(200);
    const exactPreviewStarted = performance.now();
    const exactReview = await fromGis("post", `${drafts}/${draftId}/preparation/review`)
      .send({ version: solarSelection.body.data.version }).expect(200);
    c6Evidence.exactPreviewMs = performance.now() - exactPreviewStarted;
    expect(exactReview.body.data.draft.preparationReviewed).toBe(true);
    expect(exactReview.body.data.preview.criteria).toEqual(gisSelection.criteria);
    expect(exactReview.body.data.preview.solar_publication_eligibility).toMatchObject({ state: "eligible", eligible: true });
    const reviewedTerrain = exactReview.body.data.preview.alternatives.flatMap(({ cells }) => cells)
      .filter((cell) => ["elevation-mean-m", "slope-mean-percent"].includes(cell.criterion_id));
    expect(reviewedTerrain).toHaveLength(6);
    expect(reviewedTerrain.every((cell) => cell.status === "available" && Number.isFinite(cell.value)),
      JSON.stringify(reviewedTerrain)).toBe(true);
    expect(reviewedTerrain.filter(({ criterion_id }) => criterion_id === "elevation-mean-m")
      .map(({ value }) => value).sort((a, b) => a - b))
      .toEqual(terrainSnapshots.map(({ result }) => result.result.elevation.statistics.mean).sort((a, b) => a - b));
    expect(reviewedTerrain.filter(({ criterion_id }) => criterion_id === "slope-mean-percent")
      .map(({ value }) => value).sort((a, b) => a - b))
      .toEqual(terrainSnapshots.map(({ result }) => result.result.slope.statistics.mean).sort((a, b) => a - b));
    const area6Cells = exactReview.body.data.preview.alternatives
      .find(({ geometryId }) => geometryId === geometries[2].body.id).cells;
    const area6Means = area6Cells.filter(({ criterion_id }) => ["elevation-mean-m", "slope-mean-percent"].includes(criterion_id));
    expect(area6Means).toHaveLength(2);
    expect(area6Means.every((cell) => cell.status === "available" && cell.evaluation_eligible
      && cell.representativeness?.state === "single_sample"
      && cell.representativeness?.sample_count === 1 && Number.isFinite(cell.evaluation_value)),
    JSON.stringify(area6Means)).toBe(true);
    const reviewedSolar = exactReview.body.data.preview.alternatives.flatMap(({ cells }) => cells)
      .filter((cell) => cell.criterion_id === solarCriterion);
    expect(reviewedSolar).toHaveLength(3);
    expect(reviewedSolar.every((cell) => cell.status === "available" && Number.isFinite(cell.value)),
      JSON.stringify(reviewedSolar)).toBe(true);
    expect(reviewedSolar.map((cell) => cell.value).sort((a, b) => a - b))
      .toEqual(savedSolar.map(({ result }) => result.statistics.weighted_mean).sort((a, b) => a - b));
    const preparationFingerprint = exactReview.body.data.preview.preparation_fingerprint;
    expect(preparationFingerprint).toMatch(/^[a-f0-9]{64}$/);
    const transfer = () => fromGis("post", `${drafts}/${draftId}/generate`).send({
      version: solarSelection.body.data.version, mode: "append", preparationFingerprint,
    });
    const publicationStarted = performance.now();
    const generated = await transfer();
    c6Evidence.publicationAndTransferMs = performance.now() - publicationStarted;
    expect(generated.status, JSON.stringify(generated.body)).toBe(200);
    expect((await transfer().expect(200)).body.data).toEqual(generated.body.data);
    expect(generated.body.data.generatedSelectionCurrent).toBe(true);
    expect(await Issue.countDocuments({ ownerId: owner._id })).toBe(0);
    expect(await Notification.countDocuments({ expert: expert._id })).toBe(0);

    let result = (await dss("get", `${drafts}/${draftId}`).expect(200)).body.data;
    const publicationDocumentsStarted = performance.now();
    const publicationDocuments = await Promise.all([...new Set(result.gis.alternatives.map(({ publicationId }) => publicationId))]
      .map((publicationId) => requireGis(owner, `/api/objective-comparison-publications/${publicationId}`, {}, 200)));
    c6Evidence.publicationReadMs = performance.now() - publicationDocumentsStarted;
    c6Evidence.publicationJsonBytes = publicationDocuments.reduce((sum, item) => sum + Buffer.byteLength(JSON.stringify(item.body)), 0);
    expect(result.wizard.alternatives).toHaveLength(4);
    expect(result.wizard.alternatives[0].name).toBe("Manual alternative");
    expect(result.wizard.selectedModel).toEqual(wizard.selectedModel);
    expect(result.wizard.criteria).toHaveLength(5);
    const solarWizardCriterion = result.wizard.criteria.find((item) => item.gisSource?.criterionId === solarCriterion);
    expect(solarWizardCriterion).toBeDefined();
    expect(solarWizardCriterion.gisSource.cellSources).toHaveLength(3);
    expect(result.wizard.alternatives.filter(({ gisSource }) => gisSource?.provider === "cretevalley-gis")).toHaveLength(3);
    const verifiedValuesResponse = await dss("get", `${drafts}/${draftId}/objective-values`).expect(200);
    expect(verifiedValuesResponse.body.data.draftVersion).toBe(result.version);
    const verifiedValuesByCriterion = new Map(verifiedValuesResponse.body.data.criteria.map((item) => [item.criterionId, item]));
    expect(verifiedValuesByCriterion.get(solarWizardCriterion.id)?.values.filter((item) => item.evaluationEligible))
      .toHaveLength(3);
    expect(verifiedValuesByCriterion.get(solarWizardCriterion.id)?.values.every((item) => item.unit === "kWh/m²/year"))
      .toBe(true);
    for (const criterion of result.wizard.criteria.filter((item) => item.gisSource?.criterionId
      && !item.gisSource.criterionId.startsWith("solar-"))) {
      expect(verifiedValuesByCriterion.get(criterion.id)?.values).toHaveLength(4);
    }

    const deliberatelyRemovedGeometry = geometries[0].body.id;
    const reducedWizard = {
      ...result.wizard,
      alternatives: result.wizard.alternatives.filter((item) => item.gisSource?.geometryId !== deliberatelyRemovedGeometry),
    };
    const reduced = await dss("patch", `${drafts}/${draftId}`).send({
      version: result.version, operationId: randomUUID(), wizard: reducedWizard,
    }).expect(200);
    expect(reduced.body.data.gis.alternatives).toHaveLength(2);
    for (const criterion of reduced.body.data.wizard.criteria.filter((item) => item.gisSource?.criterionId?.startsWith("solar-"))) {
      expect(criterion.gisSource.cellSources).toHaveLength(2);
      expect(criterion.gisSource.cellSources.some((item) => item.geometryId === deliberatelyRemovedGeometry)).toBe(false);
    }
    const reducedObjectiveValues = await dss("get", `${drafts}/${draftId}/objective-values`).expect(200);
    expect(reducedObjectiveValues.body.data.draftVersion).toBe(reduced.body.data.version);
    const reducedSolar = reducedObjectiveValues.body.data.criteria.find((item) => item.criterionId === solarWizardCriterion.id);
    expect(reducedSolar.values.filter((item) => item.evaluationEligible)).toHaveLength(2);
    expect(reducedSolar.values.find((item) => item.alternativeId === manual.id)).toMatchObject({ status: "missing_source", value: null });
    expect(reducedSolar.values.some((item) => item.geometryId === deliberatelyRemovedGeometry)).toBe(false);

    const explicitGisReselection = await fromGis("patch", `${drafts}/${draftId}`).send({
      version: reduced.body.data.version, operationId: randomUUID(), gis: result.gis,
    }).expect(200);
    const reselectionReview = await fromGis("post", `${drafts}/${draftId}/preparation/review`)
      .send({ version: explicitGisReselection.body.data.version }).expect(200);
    const reimported = await fromGis("post", `${drafts}/${draftId}/generate`).send({
      version: explicitGisReselection.body.data.version,
      mode: "append",
      preparationFingerprint: reselectionReview.body.data.preview.preparation_fingerprint,
    }).expect(200);
    result = (await dss("get", `${drafts}/${draftId}`).expect(200)).body.data;
    expect(result.wizard.alternatives.filter(({ gisSource }) => gisSource?.provider === "cretevalley-gis")).toHaveLength(3);
    expect(result.wizard.criteria.find((item) => item.id === solarWizardCriterion.id).gisSource.cellSources).toHaveLength(3);
    expect(result.wizard.alternatives.some((item) => item.gisSource?.geometryId === deliberatelyRemovedGeometry)).toBe(true);

    const independent = await requireGis(owner, `${firstProject}/objective-comparison/publications`, {}, 200);
    expect(independent.body.items).toEqual([]);

    const submissionCriteria = result.wizard.criteria.map((criterion) => ({
      ...criterion,
      type: criterion.gisSource?.criterionId === "elevation-mean-m" ? "cost" : criterion.type,
      ...(criterion.gisSource?.criterionId === "elevation-mean-m" ? { gisEvaluationMode: "expert" } : {}),
    }));
    const solarWeightCriterion = submissionCriteria.find((item) => item.gisSource?.criterionId === solarCriterion);
    const areaWeightCriterion = submissionCriteria.find((item) => item.gisSource?.criterionId === "geometry-area-ha");
    const elevationWeightCriterion = submissionCriteria.find((item) => item.gisSource?.criterionId === "elevation-mean-m");
    const slopeWeightCriterion = submissionCriteria.find((item) => item.gisSource?.criterionId === "slope-mean-percent");
    const manualWeightCriterion = submissionCriteria.find((item) => !item.gisSource);
    const expectedWeightsByDraftCriterion = {
      [solarWeightCriterion.id]: 0.4,
      [areaWeightCriterion.id]: 0.15,
      [elevationWeightCriterion.id]: 0.15,
      [slopeWeightCriterion.id]: 0.15,
      [manualWeightCriterion.id]: 0.15,
    };
    const submission = buildCreateIssueInfo({
      selectedModelId: model._id,
      globalDomainId: domain._id,
      addedExperts: [expert.email],
      alternatives: result.wizard.alternatives,
      criteria: submissionCriteria,
      expressionDomainConfig: {
        mode: "byCriterion",
        domainsByCriterion: Object.fromEntries(submissionCriteria.map((criterion) => [
          criterion.name,
          criterion.gisSource?.criterionId === "elevation-mean-m" ? String(expertScale._id) : String(domain._id),
        ])),
      },
      criteriaWeightingConfig: {
        mode: "creatorManual",
        payload: { weightsByCriterion: expectedWeightsByDraftCriterion },
      },
    });
    const prepared = await dss("patch", `${drafts}/${draftId}`).send({
      version: result.version,
      operationId: randomUUID(),
      wizard: {
        ...result.wizard,
        criteria: submissionCriteria,
        expressionDomainConfig: submission.expressionDomainConfig,
      },
      submission,
    }).expect(200);
    expect((await dss("get", `${drafts}/${draftId}`).expect(200)).body.data.wizard.criteria
      .find((item) => item.gisSource?.criterionId === "elevation-mean-m").gisEvaluationMode).toBe("expert");
    expect((await fromGis("get", `${drafts}/${draftId}`)).body.data.wizard).toBeUndefined();
    expect(prepared.body.data.generatedSelectionCurrent).toBe(true);
    const finish = () => dss("post", "/api/issues").send({ draftId, draftVersion: prepared.body.data.version });
    const issueGenerationStarted = performance.now();
    const created = await finish();
    c6Evidence.issueGenerationMs = performance.now() - issueGenerationStarted;
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect((await finish().expect(201)).body.data).toEqual(created.body.data);
    expect(await Issue.countDocuments({ ownerId: owner._id })).toBe(1);
    const issueId = created.body.data.issueId;
    expect(await Notification.countDocuments({ type: "invitation", issue: issueId })).toBe(1);
    const issue = await Issue.findById(issueId).lean();
    const persistedSolar = issue.gisIntegration.criteria.find((item) => item.gisCriterionId === solarCriterion);
    expect(persistedSolar).toMatchObject({ evaluationMode: "objective", referenceOnly: false, autoEvaluation: false, reason: "missing_values" });
    expect(persistedSolar.values).toHaveLength(4);
    expect(persistedSolar.values.filter((item) => item.autoEvaluation)).toHaveLength(3);
    expect(persistedSolar.values.find((item) => item.status === "missing_source")).toMatchObject({ alternative: expect.anything(), value: null });
    expect(persistedSolar.values.filter((item) => item.autoEvaluation).map((item) => item.value).sort((a, b) => a - b))
      .toEqual(savedSolar.map(({ result }) => result.statistics.weighted_mean).sort((a, b) => a - b));
    expect(persistedSolar.values.filter((item) => item.autoEvaluation).every((item) => item.provenance.rasterResolutionDegrees > 0)).toBe(true);
    expect(persistedSolar.values.filter((item) => item.autoEvaluation).every((item) => !Object.hasOwn(item.provenance, "resolutionM"))).toBe(true);
    for (const [criterionId, statistic] of [["elevation-mean-m", "elevation"], ["slope-mean-percent", "slope"]]) {
      const persisted = issue.gisIntegration.criteria.find((item) => item.gisCriterionId === criterionId);
      expect(persisted.values).toHaveLength(4);
      if (criterionId === "elevation-mean-m") {
        expect(persisted).toMatchObject({ evaluationMode: "expert", referenceOnly: false, autoEvaluation: false });
        expect(persisted.values.filter((item) => item.autoEvaluation)).toHaveLength(0);
        expect(persisted.values.filter((item) => item.status === "available").map((item) => item.referenceValue).sort((a, b) => a - b))
          .toEqual(terrainSnapshots.map(({ result }) => result.result[statistic].statistics.mean).sort((a, b) => a - b));
        expect(persisted.values.filter((item) => item.status === "available").every((item) => item.evaluationValue === null)).toBe(true);
      } else {
        expect(persisted).toMatchObject({ evaluationMode: "objective", autoEvaluation: false, reason: "missing_values" });
        expect(persisted.values.filter((item) => item.autoEvaluation)).toHaveLength(3);
      }
      expect(persisted.values.find((item) => item.status === "missing_source")).toMatchObject({ value: null });
      if (criterionId !== "elevation-mean-m") {
        expect(persisted.values.filter((item) => item.autoEvaluation).map((item) => item.value).sort((a, b) => a - b))
          .toEqual(terrainSnapshots.map(({ result }) => result.result[statistic].statistics.mean).sort((a, b) => a - b));
        expect(persisted.values.filter((item) => item.autoEvaluation).every((item) => item.provenance?.analysisId)).toBe(true);
      }
    }
    const viewPath = `/api/dss/issues/${issueId}/alternatives`;
    const frozenSourceStarted = performance.now();
    const frozen = await requireGis(owner, viewPath, {}, 200);
    c6Evidence.frozenSourceResolutionMs = performance.now() - frozenSourceStarted;
    const snapshot = frozen.body;
    const expectSameFrozenSource = (actual) => {
      expect(actual.issue.status).toBe("finished");
      expect({ ...actual, issue: snapshot.issue }).toEqual(snapshot);
    };
    expect(snapshot.alternatives.map((item) => item.geometry)).toEqual([
      geometries[2].body.geometry, geometries[1].body.geometry, geometries[0].body.geometry,
    ]);
    for (const [criterionId, statistic] of [["elevation-mean-m", "elevation"], ["slope-mean-percent", "slope"]]) {
      const values = snapshot.criteria.find((item) => item.criterionId === criterionId).values;
      expect(values.filter((item) => item.value !== null).map((item) => item.value).sort((a, b) => a - b))
        .toEqual(terrainSnapshots.map(({ result }) => result.result[statistic].statistics.mean).sort((a, b) => a - b));
      expect(values.filter((item) => item.value !== null).every((item) => item.unit === (statistic === "elevation" ? "m" : "%"))).toBe(true);
    }
    expect(snapshot.criteria.find((item) => item.criterionId === "geometry-area-ha").values.every((item) => item.value > 0 && item.unit === "ha")).toBe(true);
    const historyReadStarted = performance.now();
    const frozenSolarDetails = await Promise.all(snapshot.alternatives.map(({ id }) =>
      requireGis(owner, `${viewPath}/${id}`, {}, 200)));
    c6Evidence.historicalSnapshotReadMs = performance.now() - historyReadStarted;
    const frozenSolarSnapshots = frozenSolarDetails.flatMap(({ body }) => body.solarAnalysisSnapshots);
    expect(frozenSolarSnapshots).toHaveLength(3);
    const frozenTerrainSnapshots = frozenSolarDetails.flatMap(({ body }) => body.analysisSnapshots);
    expect(frozenTerrainSnapshots).toHaveLength(3);
    expect(frozenTerrainSnapshots.map(({ analysis_job_id }) => analysis_job_id).sort())
      .toEqual(terrainSnapshots.map(({ analysisId }) => analysisId).sort());
    expect(frozenSolarSnapshots.map((item) => item.result.statistics.weighted_mean).sort((a, b) => a - b))
      .toEqual(savedSolar.map(({ result }) => result.statistics.weighted_mean).sort((a, b) => a - b));

    // This is a declared synthetic expert matrix. GIS auto-cells are supplied
    // through the normal DSS objective context and override these typed values.
    await requireGis(expert, viewPath, {}, 403);
    await requireGis(expert, `${viewPath}/${snapshot.alternatives[0].id}`, {}, 403);
    await Participation.updateOne({ issue: issueId, expert: expert._id }, { $set: { invitationStatus: "accepted" } });
    const alternativesForEvaluation = await Alternative.find({ issue: issueId }).sort({ position: 1, _id: 1 }).lean();
    const criteriaForEvaluation = await Criterion.find({ issue: issueId, isLeaf: true }).sort({ position: 1, _id: 1 }).lean();
    const objectivePayload = Object.fromEntries(alternativesForEvaluation.map((alternative, alternativeIndex) => [
      String(alternative._id),
      Object.fromEntries(criteriaForEvaluation.map((criterion) => {
        const gisCriterion = issue.gisIntegration.criteria.find((item) => String(item.criterion) === String(criterion._id));
        const base = gisCriterion?.gisCriterionId === "elevation-mean-m" ? 0.2
          : gisCriterion?.gisCriterionId === solarCriterion ? 1800
          : gisCriterion?.gisCriterionId === "geometry-area-ha" ? 10
              : gisCriterion?.gisCriterionId === "slope-mean-percent" ? 4
              : 6;
        const value = gisCriterion?.gisCriterionId === "elevation-mean-m" ? base + alternativeIndex * 0.2 : base + alternativeIndex;
        return [String(criterion._id), value];
      })),
    ]));
    const evalPath = `/api/issues/${issueId}/evaluations/alternativeEvaluation`;
    const evaluationView = await dss("get", evalPath, expert).expect(200);
    expect(evaluationView.body.data.payload).toBeDefined();
    const submitted = await dss("post", `${evalPath}/submit`, expert)
      .send({ payload: objectivePayload }).expect(200);
    expect(submitted.body.data.completed).toBe(true);
    const computeResponse = await dss("post", `${evalPath}/compute`).send({}).expect(200);
    expect(computeResponse.body.data.result.rankedAlternatives).toHaveLength(4);
    const stage = await IssueStageResult.findOne({ issue: issueId, stage: "alternativeEvaluation", consensusPhase: 0 }).lean();
    expect(stage?.result?.modelExecution).toMatchObject({
      kind: "decisionModelsService", apiModelKey: "topsis", apiEndpointPath: "/topsis",
    });
    const persistedMatrix = alternativesForEvaluation.map((alternative) =>
      criteriaForEvaluation.map((criterion) => stage.result.standardResult.collectiveEvaluations[String(alternative._id)][String(criterion._id)]));
    expect(stage.result.rawOutput.collective_matrix).toEqual(persistedMatrix);
    const collectiveMatrix = stage.result.rawOutput.collective_matrix;
    const objectiveColumns = criteriaForEvaluation.map((criterion, column) => ({ criterion, column }))
      .filter(({ column }) => collectiveMatrix.some((row) => row[column] !== collectiveMatrix[0][column]));
    const allColumnsConstant = objectiveColumns.length === 0;
    const effectiveCriteria = allColumnsConstant
      ? criteriaForEvaluation.map((criterion, column) => ({ criterion, column }))
      : objectiveColumns;
    const effectiveMatrix = stage.result.rawOutput.matrix_used;
    expect(effectiveMatrix).toHaveLength(alternativesForEvaluation.length);
    expect(effectiveMatrix[0]).toHaveLength(effectiveCriteria.length);
    for (const [alternativeIndex, alternative] of alternativesForEvaluation.entries()) {
      for (const [criterionIndex, criterion] of criteriaForEvaluation.entries()) {
        const gisCriterion = issue.gisIntegration.criteria.find((item) => String(item.criterion) === String(criterion._id));
        const gisCell = gisCriterion?.values.find((item) => String(item.alternative) === String(alternative._id));
        const submittedValue = objectivePayload[String(alternative._id)][String(criterion._id)];
        const expectedValue = gisCell?.autoEvaluation === true ? gisCell.value : submittedValue;
        expect(collectiveMatrix[alternativeIndex][criterionIndex]).toBe(expectedValue);
        const effectiveColumn = effectiveCriteria.findIndex(({ column }) => column === criterionIndex);
        if (effectiveColumn >= 0) expect(effectiveMatrix[alternativeIndex][effectiveColumn]).toBe(expectedValue);
        if (gisCell?.autoEvaluation === true) {
          expect(gisCell.value).not.toBe(submittedValue);
        }
      }
    }
    const issueAfterCompute = await Issue.findById(issueId).lean();
    const exactWeights = criteriaForEvaluation.map((criterion) => issueAfterCompute.modelParameters.weights[String(criterion._id)]);
    const directions = criteriaForEvaluation.map((criterion) => criterion.type === "cost" ? "min" : "max");
    const matrix = stage.result.rawOutput.matrix_used;
    const allConstantColumns = matrix[0].every((_value, column) => matrix.every((row) => row[column] === matrix[0][column]));
    const retainedColumns = allConstantColumns ? matrix[0].map((_value, index) => index)
      : matrix[0].map((_value, index) => index).filter((column) => matrix.some((row) => row[column] !== matrix[0][column]));
    const retainedWeights = retainedColumns.map((column) => exactWeights[column]);
    const retainedDirections = retainedColumns.map((column) => directions[column]);
    const normalized = matrix.map((row) => retainedColumns.map((column, retainedIndex) => {
      const norm = Math.sqrt(matrix.reduce((total, item) => total + item[column] ** 2, 0));
      return row[column] / norm * retainedWeights[retainedIndex];
    }));
    const idealBest = retainedDirections.map((direction, index) => {
      const values = normalized.map((row) => row[index]);
      return direction === "max" ? Math.max(...values) : Math.min(...values);
    });
    const idealWorst = retainedDirections.map((direction, index) => {
      const values = normalized.map((row) => row[index]);
      return direction === "max" ? Math.min(...values) : Math.max(...values);
    });
    const independentScores = normalized.map((row) => {
      const positive = Math.sqrt(row.reduce((total, value, index) => total + (value - idealBest[index]) ** 2, 0));
      const negative = Math.sqrt(row.reduce((total, value, index) => total + (value - idealWorst[index]) ** 2, 0));
      return negative / (positive + negative);
    });
    const pluginScores = stage.result.rawOutput.collective_scores;
    expect(pluginScores).toHaveLength(independentScores.length);
    pluginScores.forEach((score, index) => expect(score).toBeCloseTo(independentScores[index], 10));
    expect(stage.result.standardResult.rankedAlternatives.map(({ alternativeId }) => alternativeId))
      .toEqual([...independentScores.keys()].sort((left, right) => independentScores[right] - independentScores[left])
        .map((index) => String(alternativesForEvaluation[index]._id)));
    expect(exactWeights.reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1, 12);
    await requireGis(stranger, viewPath, {}, 403);
    const firstAlternative = `${viewPath}/${snapshot.alternatives[0].id}`;
    const terrainModelJob = await requireGis(owner, `${firstAlternative}/terrain-model`, { method: "POST" }, 200);
    expect(terrainModelJob.body).toMatchObject({ status: "completed", model_origin: "published_analysis" });
    const terrainModel = await requireGis(owner,
      `${firstAlternative}/terrain-model/${terrainModelJob.body.analysis_id}?max_dimension=64&include_derivatives=true`, {}, 200);
    expect(terrainModel.body.analysis_id).toBe(terrainModelJob.body.analysis_id);
    expect(terrainModel.body.source).toBe("Copernicus DEM GLO-30 Public");
    expect(terrainModel.body.grid.values_m.some((row) => row.some((value) => Number.isFinite(value)))).toBe(true);
    c6Evidence.recoveredTerrainModel = {
      analysisId: terrainModel.body.analysis_id,
      dimensions: { rows: terrainModel.body.grid.rows, columns: terrainModel.body.grid.columns },
      derivativeVersion: terrainModel.body.derivatives?.derivative_version ?? null,
    };
    const expertView = await requireGis(expert, viewPath, {}, 200);
    expectSameFrozenSource(expertView.body);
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
    const remainingProjectGeometries = await requireGis(owner, `${firstProject}/geometries?limit=50`, {}, 200);
    for (const item of remainingProjectGeometries.body.items) {
      const current = await requireGis(owner, `${firstProject}/geometries/${item.id}`, {}, 200);
      await requireGis(owner, `${firstProject}/geometries/${item.id}`, {
        method: "DELETE", headers: { "If-Match": current.headers.get("etag") },
      }, 204);
    }
    await requireGis(owner, firstProject, { method: "DELETE", headers: { "If-Match": projects[0].headers.get("etag") } }, 204);
    expectSameFrozenSource((await requireGis(owner, viewPath, {}, 200)).body);
    const deletedAlternativeIndex = snapshot.alternatives.findIndex((item) => item.geometryId === geometries[0].body.id);
    expect(deletedAlternativeIndex).toBeGreaterThanOrEqual(0);
    const frozenAfterDelete = await requireGis(owner, `${viewPath}/${snapshot.alternatives[deletedAlternativeIndex].id}`, {}, 200);
    expect(frozenAfterDelete.body.solarAnalysisSnapshots).toEqual(
      frozenSolarDetails[deletedAlternativeIndex].body.solarAnalysisSnapshots,
    );

    const newFromGis = (await fromGis("post", `${drafts}/current`).expect(200)).body.data;
    expect(newFromGis.id).not.toBe(draftId);
    expect((await dss("get", `${drafts}/${newFromGis.id}`).expect(200)).body.data.wizard.selectedModel.apiModelKey).toBe("topsis");
    const newDraft = (await dss("get", `${drafts}/${newFromGis.id}`).expect(200)).body.data;
    const retainedManualAlternative = { id: randomUUID(), name: "Retained manual alternative", description: "Synthetic QA." };
    const retainedManualCriterion = { id: randomUUID(), name: "Retained manual criterion", type: "benefit", children: [] };
    const seededManual = await dss("patch", `${drafts}/${newFromGis.id}`).send({
      version: newDraft.version, operationId: randomUUID(), wizard: {
        ...newDraft.wizard,
        alternatives: [...(newDraft.wizard.alternatives ?? []), retainedManualAlternative],
        criteria: [...(newDraft.wizard.criteria ?? []), retainedManualCriterion],
      },
    }).expect(200);
    const survivor = geometries[1];
    const survivingPath = `/api/projects/${survivor.body.project_id}/geometries/${survivor.body.id}`;
    const renamed = await requireGis(owner, survivingPath, {
      method: "PATCH", data: { name: "Renamed after publication", geometry: polygon(24.65) },
      headers: { "If-Match": survivor.headers.get("etag") },
    }, 200);
    const staleGeometrySelection = await fromGis("patch", `${drafts}/${newFromGis.id}`).send({
      version: seededManual.body.data.version, operationId: randomUUID(), gis: { step: 2, alternatives: [reference(survivor)], criteria: [] },
    }).expect(200);
    await fromGis("post", `${drafts}/${newFromGis.id}/generate`).send({
      version: staleGeometrySelection.body.data.version, mode: "append",
    }).expect(412);

    const saveSolarSnapshot = async (geometryDocument, productId) => {
      const calculation = await requireGis(owner, "/api/solar/zonal-statistics", {
        method: "POST", data: { geometry: geometryDocument.body.geometry, product_id: productId },
      }, 200);
      const executionFingerprint = calculation.headers.get("x-solar-execution-fingerprint");
      return requireGis(owner,
        `/api/projects/${projects[1].body.id}/geometries/${survivor.body.id}/solar-analyses`, {
          method: "POST", data: {
            geometry_revision: geometryDocument.body.geometry_revision,
            product_id: productId,
            execution_fingerprint: executionFingerprint,
          },
        }, 201);
    };
    const snapshotA = await saveSolarSnapshot(renamed, solarProduct);
    const reviewedSelection = await fromGis("patch", `${drafts}/${newFromGis.id}`).send({
      version: staleGeometrySelection.body.data.version, operationId: randomUUID(),
      gis: { step: 2, alternatives: [reference(renamed)], criteria: [solarCriterion, secondSolarCriterion] },
    }).expect(200);
    const reviewA = await fromGis("post", `${drafts}/${newFromGis.id}/preparation/review`)
      .send({ version: reviewedSelection.body.data.version }).expect(200);
    const fingerprintA = reviewA.body.data.preview.preparation_fingerprint;
    expect(reviewA.body.data.preview.solar_publication_eligibility.state).toBe("blocked");
    const snapshotB = await saveSolarSnapshot(renamed, secondSolarProduct);
    expect(snapshotB.body.id).not.toBe(snapshotA.body.id);
    const reviewB = await fromGis("post", `${drafts}/${newFromGis.id}/preparation/review`)
      .send({ version: reviewedSelection.body.data.version }).expect(200);
    const fingerprintB = reviewB.body.data.preview.preparation_fingerprint;
    expect(fingerprintB).not.toBe(fingerprintA);
    expect(reviewB.body.data.preview.solar_publication_eligibility.state).toBe("eligible");
    const stalePreparation = await fromGis("post", `${drafts}/${newFromGis.id}/generate`).send({
      version: reviewedSelection.body.data.version, mode: "append", preparationFingerprint: fingerprintA,
    });
    expect(stalePreparation.status, JSON.stringify(stalePreparation.body)).toBe(409);
    expect(stalePreparation.body.error.code).toBe("GIS_PREPARATION_CHANGED");
    const unchangedDraft = (await dss("get", `${drafts}/${newFromGis.id}`).expect(200)).body.data;
    expect(unchangedDraft.version).toBe(reviewedSelection.body.data.version);
    expect(unchangedDraft.wizard).toEqual(seededManual.body.data.wizard);
    expect((await IssueDraft.findById(newFromGis.id).lean()).gis.reviewedPreparation.fingerprint).toBe(fingerprintB);

    const currentGeometry = reference(renamed);
    const refreshedReview = await fromGis("post", `${drafts}/${newFromGis.id}/preparation/review`)
      .send({ version: unchangedDraft.version }).expect(200);
    const refreshedFingerprint = refreshedReview.body.data.preview.preparation_fingerprint;
    expect(refreshedFingerprint).not.toBe(fingerprintA);
    const generatedSolarDraft = await fromGis("post", `${drafts}/${newFromGis.id}/generate`).send({
      version: unchangedDraft.version, mode: "append", preparationFingerprint: refreshedFingerprint,
    }).expect(200);
    const solarWizard = (await dss("get", `${drafts}/${newFromGis.id}`).expect(200)).body.data.wizard;
    expect(solarWizard.alternatives).toHaveLength(2);
    expect(solarWizard.criteria.flatMap((item) => item.children?.length ? item.children : [item])).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: retainedManualCriterion.id }),
      expect.objectContaining({ gisSource: expect.objectContaining({ criterionId: solarCriterion }) }),
      expect.objectContaining({ gisSource: expect.objectContaining({ criterionId: secondSolarCriterion }) }),
    ]));

    const fresh = await fromGis("patch", `${drafts}/${newFromGis.id}`).send({
      version: generatedSolarDraft.body.data.version, operationId: randomUUID(), gis: { step: 2, alternatives: [currentGeometry], criteria: [] },
    }).expect(200);
    await fromGis("post", `${drafts}/${newFromGis.id}/generate`).send({
      version: fresh.body.data.version, mode: "replace",
    }).expect(200);
    const standaloneWizard = (await dss("get", `${drafts}/${newFromGis.id}`).expect(200)).body.data.wizard;
    expect(standaloneWizard.alternatives).toHaveLength(2);
    expect(standaloneWizard.alternatives).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: retainedManualAlternative.id, name: retainedManualAlternative.name }),
      expect.objectContaining({ name: "Renamed after publication" }),
    ]));
    expect(standaloneWizard.criteria).toEqual([expect.objectContaining({
      id: retainedManualCriterion.id, name: retainedManualCriterion.name,
    })]);
    expect(await Issue.countDocuments({ ownerId: owner._id })).toBe(1);
    expectSameFrozenSource((await requireGis(owner, viewPath, {}, 200)).body);
    if (process.env.C6_EVIDENCE_FILE) {
      const topographicTransfer = ["elevation-mean-m", "slope-mean-percent"].map((criterionId) => {
        const criterion = issue.gisIntegration.criteria.find((item) => item.gisCriterionId === criterionId);
        return {
          criterionId,
          unit: criterion.unit,
          values: criterion.values.filter((item) => item.autoEvaluation).map((item) => ({
            alternativeId: String(item.alternative),
            value: item.value,
            analysisId: item.provenance.analysisId,
          })),
        };
      });
      writeFileSync(process.env.C6_EVIDENCE_FILE, JSON.stringify({
        issueId,
        alternatives: alternativesForEvaluation.map(({ name }) => name),
        criteria: criteriaForEvaluation.map(({ name, type }, index) => ({
          name, direction: directions[index], weight: exactWeights[index], type,
        })),
        matrix: stage.result.rawOutput.collective_matrix,
        objectiveMatrixUsed: stage.result.rawOutput.matrix_used,
        topographicTransfer,
        terrainAnalyses: terrainSnapshots.map(({ analysisId, result: analysis }, index) => ({
          analysisId,
          geometryId: geometries[index].body.id,
          geometryRevision: geometries[index].body.geometry_revision,
          geometry: analysis.geometry,
          elevationMeanM: analysis.result.elevation.statistics.mean,
          slopeMeanPercent: analysis.result.slope.statistics.mean,
          elevationStatus: analysis.result.elevation.status,
          slopeStatus: analysis.result.slope.status,
          analysisSchemaVersion: terrainSnapshots[index].snapshot.analysis_schema_version,
          analysisAlgorithmVersion: terrainSnapshots[index].snapshot.analysis_algorithm_version,
        })),
        pluginScores,
        independentScores,
        rankedAlternativeNames: stage.result.standardResult.rankedAlternatives.map(({ alternativeId }) =>
          alternativesForEvaluation.find((alternative) => String(alternative._id) === alternativeId)?.name),
        c6Evidence,
      }, null, 2));
    }
  }, 120_000);

  it("records isolated topographic, single-cell and SARAH3 eligibility evidence", async () => {
    const owner = await createConfirmedUser();
    sessionTokens.clear();
    const session = await createAuthenticatedSession({
      userId: owner._id,
      role: owner.role ?? "user",
      authVersion: Number(owner.authVersion ?? 0),
    });
    sessionTokens.set(String(owner._id), session.accessToken);

    const rectangle = (west, south, east, north) => ({
      type: "Polygon",
      coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]],
    });
    const project = await requireGis(owner, "/api/projects", {
      method: "POST", data: { name: "FIX.04A eligibility matrix synthetic" },
    }, 201);
    const projectPath = `/api/projects/${project.body.id}`;
    const fixtures = [
      { key: "area5", name: "Area 5 SARAH3 coverage-edge sample", geometry: rectangle(-65.01, 0.495, -64.99, 0.505) },
      { key: "jaen", name: "Jaén local tile sample", geometry: rectangle(-3.76, 37.75, -3.75, 37.76) },
      // Derived from the actual 30 m grid center in the first Crete fixture;
      // the polygon is deliberately smaller than one terrain pixel.
      { key: "area6SingleCell", name: "Area 6 single-cell synthetic", geometry: rectangle(
        25.135179227346937, 35.335899159052205, 25.135279227346937, 35.335999159052205,
      ) },
      {
        key: "area5MultiPolygon",
        name: "Area 5 multipolygon persistence synthetic",
        geometry: {
          type: "MultiPolygon",
          coordinates: [
            [[[-65.008, 0.496], [-65.004, 0.496], [-65.004, 0.5], [-65.008, 0.5], [-65.008, 0.496]]],
            [[[-65.002, 0.5], [-64.998, 0.5], [-64.998, 0.504], [-65.002, 0.504], [-65.002, 0.5]]],
          ],
        },
      },
    ];
    const surfaces = [];
    for (const fixture of fixtures) {
      const saved = await requireGis(owner, `${projectPath}/geometries`, {
        method: "POST", data: { name: fixture.name, geometry: fixture.geometry },
      }, 201);
      let terrain;
      try {
        terrain = await saveTerrainAnalysis(owner, project.body.id, saved);
      } catch (error) {
        throw new Error(`${fixture.key} (${fixture.name}) failed: ${error.message}`, { cause: error });
      }
      surfaces.push({ ...fixture, geometryDocument: saved, terrain });
    }

    // The local SARAH3 mask edge at this Crete coastal box coincides with
    // water-only Copernicus cells. Keep this as an explicit failure fixture:
    // the API must not persist a terrain result without valid land samples.
    const maskEdgeFixture = {
      key: "sarah3MaskEdgeCoastal",
      name: "SARAH3 masked-edge coastal synthetic",
      geometry: rectangle(24.032, 35.782, 24.068, 35.818),
    };
    const maskEdgeSaved = await requireGis(owner, `${projectPath}/geometries`, {
      method: "POST", data: { name: maskEdgeFixture.name, geometry: maskEdgeFixture.geometry },
    }, 201);
    const maskEdgeBase = `${projectPath}/geometries/${maskEdgeSaved.body.id}`;
    const maskEdgeStarted = await gis(owner, `${maskEdgeBase}/analysis/jobs`, {
      method: "POST", data: { geometry_revision: maskEdgeSaved.body.geometry_revision },
    });
    expect([200, 202], JSON.stringify(maskEdgeStarted.body)).toContain(maskEdgeStarted.status);
    let maskEdgeJob = maskEdgeStarted.body;
    const maskEdgeDeadline = Date.now() + 120_000;
    while (maskEdgeJob.status !== "failed" && maskEdgeJob.status !== "completed" && Date.now() < maskEdgeDeadline) {
      await new Promise((resolve) => setTimeout(resolve, 750));
      maskEdgeJob = (await requireGis(owner, `/api/analysis/jobs/${maskEdgeStarted.body.analysis_id}`, {}, 200)).body;
    }
    expect(maskEdgeJob.status, JSON.stringify(maskEdgeJob)).toBe("failed");
    expect(maskEdgeJob.error).toMatchObject({ code: "terrain_preparation_failed" });
    const maskEdgeSnapshots = await requireGis(owner, `${maskEdgeBase}/analyses`, {}, 200);
    expect(maskEdgeSnapshots.body.items).toHaveLength(0);
    const maskEdgeSurface = { ...maskEdgeFixture, geometryDocument: maskEdgeSaved };
    const singleSolarCellFixture = {
      key: "singleSolarCell",
      name: "PVGIS single-cell synthetic",
      geometry: rectangle(24.675015641164874, 35.175015641164874, 24.675115641164874, 35.175115641164874),
    };
    const singleSolarCellSaved = await requireGis(owner, `${projectPath}/geometries`, {
      method: "POST", data: { name: singleSolarCellFixture.name, geometry: singleSolarCellFixture.geometry },
    }, 201);
    const singleSolarCellSurface = { ...singleSolarCellFixture, geometryDocument: singleSolarCellSaved };

    const reference = (surface) => ({
      projectId: surface.geometryDocument.body.project_id,
      geometryId: surface.geometryDocument.body.id,
      version: surface.geometryDocument.body.version,
    });
    const terrainCriterionIds = [
      "elevation-minimum-m", "elevation-maximum-m", "elevation-mean-m",
      "elevation-standard-deviation-m", "elevation-maximum-relief-m",
      "slope-minimum-percent", "slope-maximum-percent", "slope-mean-percent",
      "slope-standard-deviation-percent", "slope-up-to-5-percent", "slope-up-to-15-percent",
      "slope-up-to-30-percent", "slope-over-60-percent",
      "aspect-north-percent", "aspect-east-percent", "aspect-south-percent", "aspect-west-percent",
      "aspect-southern-quadrants-percent", "aspect-flat-percent",
    ];
    const allCriteria = ["geometry-area-ha", "geometry-perimeter-m", ...terrainCriterionIds];
    const terrainCriteria = ["geometry-area-ha", "elevation-mean-m", "slope-mean-percent"];
    const matrixRows = [];
    for (const surface of surfaces) {
      const preview = await requireGis(owner, "/api/issue-preparation/preview", {
        method: "POST", data: { alternatives: [reference(surface)], criteria: terrainCriteria },
      }, 200);
      const cells = preview.body.alternatives[0].cells;
      matrixRows.push({
        fixture: surface.key,
        geometryType: surface.geometryDocument.body.geometry.type,
        geometryId: surface.geometryDocument.body.id,
        geometryRevision: surface.geometryDocument.body.geometry_revision,
        analysisId: surface.terrain.analysisId,
        schemaVersion: surface.terrain.result.schema_version,
        analysisSchemaVersion: surface.terrain.snapshot.analysis_schema_version,
        analysisAlgorithmVersion: surface.terrain.snapshot.analysis_algorithm_version,
        terrain: ["elevation", "slope", "aspect"].map((variable) => ({
          variable,
          status: surface.terrain.result.result[variable].status,
          count: surface.terrain.result.result[variable].quality?.valid_pixel_count ?? null,
        })),
        selectedCriteria: cells.map(({ criterion_id, unit, value, status, quality }) => ({
          criterionId: criterion_id, unit, value, status, quality,
        })),
      });
    }

    const solarProducts = [
      {
        criterionId: "solar-irradiation-mean-pvgis6-sarah3-horizontal-2014-2024",
        productId: "pvgis6.annual_irradiation.sarah3.horizontal.2014-2024",
      },
      {
        criterionId: "solar-irradiation-mean-pvgis6-era5-horizontal-2014-2024",
        productId: "pvgis6.annual_irradiation.era5.horizontal.2014-2024",
      },
      {
        criterionId: "solar-irradiation-mean-pvgis6-sarah3-optimal-2014-2024",
        productId: "pvgis6.annual_irradiation.sarah3.optimal_surface_tilt.2014-2024",
      },
      {
        criterionId: "solar-irradiation-mean-pvgis6-era5-optimal-2014-2024",
        productId: "pvgis6.annual_irradiation.era5.optimal_surface_tilt.2014-2024",
      },
    ];
    const solarSnapshots = [];
    for (const surface of [surfaces[0], surfaces[2], singleSolarCellSurface, maskEdgeSurface]) {
      for (const product of solarProducts) {
        const calculation = await requireGis(owner, "/api/solar/zonal-statistics", {
          method: "POST", data: { geometry: surface.geometryDocument.body.geometry, product_id: product.productId },
        }, 200);
        const saved = await requireGis(owner,
          `${projectPath}/geometries/${surface.geometryDocument.body.id}/solar-analyses`, {
            method: "POST", data: {
              geometry_revision: surface.geometryDocument.body.geometry_revision,
              product_id: product.productId,
              execution_fingerprint: calculation.headers.get("x-solar-execution-fingerprint"),
            },
          }, 201);
        expect(saved.body.result).toEqual(calculation.body);
        solarSnapshots.push({ surface, ...product, calculation, saved });
      }
    }

    const smallSolar = solarSnapshots.find((item) => item.surface.key === "singleSolarCell" && item.productId.includes("sarah3"));
    const area5Sarah3 = solarSnapshots.find((item) => item.surface.key === "area5" && item.productId.includes("sarah3"));
    const area5Era5 = solarSnapshots.find((item) => item.surface.key === "area5" && item.productId.includes("era5"));
    const area5Sarah3Optimal = solarSnapshots.find((item) => item.surface.key === "area5" && item.productId.includes("sarah3.optimal"));
    const area5Era5Optimal = solarSnapshots.find((item) => item.surface.key === "area5" && item.productId.includes("era5.optimal"));
    const edgeSarah3 = solarSnapshots.find((item) => item.surface.key === "sarah3MaskEdgeCoastal" && item.productId.includes("sarah3"));
    const edgeEra5 = solarSnapshots.find((item) => item.surface.key === "sarah3MaskEdgeCoastal" && item.productId.includes("era5"));
    const edgeSarah3Optimal = solarSnapshots.find((item) => item.surface.key === "sarah3MaskEdgeCoastal" && item.productId.includes("sarah3.optimal"));
    const edgeEra5Optimal = solarSnapshots.find((item) => item.surface.key === "sarah3MaskEdgeCoastal" && item.productId.includes("era5.optimal"));
    const area5TopographyOnly = await requireGis(owner, "/api/issue-preparation/preview", {
      method: "POST", data: { alternatives: [reference(surfaces[0])], criteria: allCriteria },
    }, 200);
    expect(area5TopographyOnly.body.solar_publication_eligibility).toMatchObject({ state: "not_requested", eligible: true });
    expect(area5TopographyOnly.body.alternatives[0].cells.map(({ criterion_id }) => criterion_id))
      .not.toContain(area5Sarah3.criterionId);
    expect(area5TopographyOnly.body.alternatives[0].cells).toHaveLength(allCriteria.length);
    expect(area5TopographyOnly.body.alternatives[0].cells.every(({ status, value }) =>
      status === "available" && Number.isFinite(value))).toBe(true);

    const area5IndividualCriteria = [];
    for (const criterionId of allCriteria) {
      const individual = await requireGis(owner, "/api/issue-preparation/preview", {
        method: "POST", data: { alternatives: [reference(surfaces[0])], criteria: [criterionId] },
      }, 200);
      const cell = individual.body.alternatives[0].cells[0];
      expect(individual.body.alternatives[0].cells).toHaveLength(1);
      expect(cell).toMatchObject({ criterion_id: criterionId, status: "available", value: expect.any(Number) });
      area5IndividualCriteria.push({ criterionId, value: cell.value, unit: cell.unit, status: cell.status });
    }

    const area6AllCriteriaPreview = await requireGis(owner, "/api/issue-preparation/preview", {
      method: "POST", data: { alternatives: [reference(surfaces[2])], criteria: allCriteria },
    }, 200);
    const area6Cells = area6AllCriteriaPreview.body.alternatives[0].cells;
    expect(area6Cells.find(({ criterion_id }) => criterion_id === "geometry-area-ha"))
      .toMatchObject({ status: "available", evaluation_eligible: true });
    expect(area6Cells.find(({ criterion_id }) => criterion_id === "geometry-perimeter-m"))
      .toMatchObject({ status: "available", evaluation_eligible: true });
    expect(area6Cells.filter(({ criterion_id }) => ["elevation-mean-m", "slope-mean-percent"].includes(criterion_id))
      .every((cell) => cell.status === "available" && cell.evaluation_eligible
        && cell.representativeness?.state === "single_sample" && cell.representativeness?.sample_count === 1),
    JSON.stringify(area6Cells)).toBe(true);
    expect(area6Cells.filter(({ criterion_id }) => !["geometry-area-ha", "geometry-perimeter-m", "elevation-mean-m", "slope-mean-percent"].includes(criterion_id))
      .every((cell) => cell.evaluation_eligible === false && cell.evaluation_value === null),
    JSON.stringify(area6Cells)).toBe(true);
    const crossUtmZonePreview = await requireGis(owner, "/api/issue-preparation/preview", {
      method: "POST",
      data: {
        alternatives: [reference(surfaces[0]), reference(surfaces[1])],
        criteria: ["elevation-mean-m", "slope-mean-percent"],
      },
    }, 200);
    const crossZoneCells = crossUtmZonePreview.body.alternatives.flatMap(({ cells }) => cells);
    expect(crossZoneCells).toHaveLength(4);
    expect(crossZoneCells.every(({ status, value }) => status === "available" && Number.isFinite(value))).toBe(true);

    const area5Era5OnlyPreview = await requireGis(owner, "/api/issue-preparation/preview", {
      method: "POST",
      data: { alternatives: [reference(surfaces[0])], criteria: [...allCriteria, area5Era5.criterionId] },
    }, 200);
    expect(area5Era5OnlyPreview.body.solar_publication_eligibility).toMatchObject({ state: "eligible", eligible: true });
    expect(area5Era5OnlyPreview.body.alternatives[0].cells.find(({ criterion_id }) =>
      criterion_id === area5Era5.criterionId)).toMatchObject({ status: "available", evaluation_eligible: true });
    const area5Era5OptimalOnlyPreview = await requireGis(owner, "/api/issue-preparation/preview", {
      method: "POST", data: { alternatives: [reference(surfaces[0])], criteria: [area5Era5Optimal.criterionId] },
    }, 200);
    expect(area5Era5OptimalOnlyPreview.body.solar_publication_eligibility).toMatchObject({ state: "eligible", eligible: true });

    const area5SelectedSolarPreview = await requireGis(owner, "/api/issue-preparation/preview", {
      method: "POST",
      data: {
        alternatives: [reference(surfaces[0])],
        criteria: [...terrainCriteria, area5Sarah3.criterionId, area5Era5.criterionId],
      },
    }, 200);
    const area5SolarCells = area5SelectedSolarPreview.body.alternatives[0].cells.filter(({ criterion_id }) =>
      [area5Sarah3.criterionId, area5Era5.criterionId].includes(criterion_id));
    const area5SelectedOptimalPreview = await requireGis(owner, "/api/issue-preparation/preview", {
      method: "POST", data: {
        alternatives: [reference(surfaces[0])], criteria: [area5Sarah3Optimal.criterionId, area5Era5Optimal.criterionId],
      },
    }, 200);
    const area5OptimalCells = area5SelectedOptimalPreview.body.alternatives[0].cells;

    const solarPreview = await requireGis(owner, "/api/issue-preparation/preview", {
      method: "POST",
      data: {
        alternatives: [reference(edgeSarah3.surface)],
        criteria: [...terrainCriteria, edgeSarah3.criterionId, edgeEra5.criterionId],
      },
    }, 200);
    const solarCells = solarPreview.body.alternatives[0].cells.filter(({ criterion_id }) =>
      [edgeSarah3.criterionId, edgeEra5.criterionId].includes(criterion_id));
    const solarOptimalPreview = await requireGis(owner, "/api/issue-preparation/preview", {
      method: "POST", data: {
        alternatives: [reference(edgeSarah3Optimal.surface)], criteria: [edgeSarah3Optimal.criterionId, edgeEra5Optimal.criterionId],
      },
    }, 200);
    const solarOptimalCells = solarOptimalPreview.body.alternatives[0].cells;
    expect(smallSolar.saved.body.result.representativeness.state).toBe("single_cell");
    const completeSingleCellSolar = solarSnapshots.filter((item) => item.surface.key === "singleSolarCell");
    expect(completeSingleCellSolar).toHaveLength(4);
    expect(completeSingleCellSolar.every((item) => item.saved.body.result.status === "available"
      && item.saved.body.result.representativeness.state === "single_cell"), JSON.stringify(completeSingleCellSolar.map(({ productId, saved }) => ({
        productId, status: saved.body.result.status, representativeness: saved.body.result.representativeness,
      })))).toBe(true);
    expect(matrixRows.find(({ fixture }) => fixture === "area6SingleCell").terrain[0].count).toBe(1);
    expect(area5SolarCells.find(({ criterion_id }) => criterion_id === area5Sarah3.criterionId)?.status).toBe("partial_data");
    expect(area5SolarCells.find(({ criterion_id }) => criterion_id === area5Era5.criterionId)?.status).toBe("available");
    expect(area5SelectedSolarPreview.body.solar_publication_eligibility).toMatchObject({ state: "blocked", eligible: false });
    expect(area5OptimalCells.find(({ criterion_id }) => criterion_id === area5Sarah3Optimal.criterionId)?.status).toBe("partial_data");
    expect(area5OptimalCells.find(({ criterion_id }) => criterion_id === area5Era5Optimal.criterionId)?.status).toBe("available");
    expect(area5SelectedOptimalPreview.body.solar_publication_eligibility).toMatchObject({ state: "blocked", eligible: false });
    expect(solarCells.find(({ criterion_id }) => criterion_id === edgeSarah3.criterionId)?.status).toBe("partial_data");
    expect(solarCells.find(({ criterion_id }) => criterion_id === edgeEra5.criterionId)).toBeDefined();
    expect(solarOptimalCells.find(({ criterion_id }) => criterion_id === edgeSarah3Optimal.criterionId)?.status).toBe("partial_data");
    expect(solarOptimalCells.find(({ criterion_id }) => criterion_id === edgeEra5Optimal.criterionId)).toBeDefined();
    expect(solarOptimalPreview.body.solar_publication_eligibility).toMatchObject({ state: "blocked", eligible: false });

    if (process.env.FIX04A_MATRIX_EVIDENCE_FILE) {
      writeFileSync(process.env.FIX04A_MATRIX_EVIDENCE_FILE, JSON.stringify({
        fixtures: matrixRows,
        area5SolarEligibility: {
          topographyOnly: {
            solarPublicationEligibility: area5TopographyOnly.body.solar_publication_eligibility,
            cells: area5TopographyOnly.body.alternatives[0].cells,
          },
          individualCriteria: area5IndividualCriteria,
          era5OnlyAfterRemovingSarah3: {
            solarPublicationEligibility: area5Era5OnlyPreview.body.solar_publication_eligibility,
            cell: area5Era5OnlyPreview.body.alternatives[0].cells.find(({ criterion_id }) =>
              criterion_id === area5Era5.criterionId),
          },
          selectedSarah3: {
            solarPublicationEligibility: area5SelectedSolarPreview.body.solar_publication_eligibility,
            cells: area5SolarCells,
          },
        },
        area6AllCriteria: area6AllCriteriaPreview.body.alternatives[0].cells,
        crossUtmZone: {
          crsByFixture: surfaces.slice(0, 2).map((surface) => ({
            fixture: surface.key,
            crs: surface.terrain.snapshot.horizontal_crs ?? surface.terrain.result.result.elevation.quality.crs,
          })),
          cells: crossZoneCells,
        },
        coastalMaskEdgeTerrain: {
          geometryId: maskEdgeSaved.body.id,
          jobStatus: maskEdgeJob.status,
          error: maskEdgeJob.error,
          persistedAnalysisCount: maskEdgeSnapshots.body.items.length,
        },
        singleCellSolar: {
          geometryId: smallSolar.surface.geometryDocument.body.id,
          value: smallSolar.saved.body.result.statistics.weighted_mean,
          unit: smallSolar.saved.body.result.unit,
          quality: smallSolar.saved.body.result.quality,
          representativeness: smallSolar.saved.body.result.representativeness,
        },
        sarah3MaskedEdge: {
          geometryId: edgeSarah3.surface.geometryDocument.body.id,
          sarah3: { value: edgeSarah3.saved.body.result.statistics.weighted_mean, status: edgeSarah3.saved.body.result.status, quality: edgeSarah3.saved.body.result.quality },
          era5: { value: edgeEra5.saved.body.result.statistics.weighted_mean, status: edgeEra5.saved.body.result.status, quality: edgeEra5.saved.body.result.quality },
          preview: solarCells,
          solarPublicationEligibility: solarPreview.body.solar_publication_eligibility,
        },
      }, null, 2));
    }
  }, 180_000);

  it("runs a manual ARAS Issue with immutable solar references through the active model service", async () => {
    const owner = await createConfirmedUser();
    const expert = await createConfirmedUser();
    sessionTokens.clear();
    for (const user of [owner, expert]) {
      const session = await createAuthenticatedSession({
        userId: user._id,
        role: user.role ?? "user",
        authVersion: Number(user.authVersion ?? 0),
      });
      sessionTokens.set(String(user._id), session.accessToken);
    }
    const dss = (method, path, actor = owner) => request(listener)[method](path)
      .set("Authorization", `Bearer ${accessToken(actor)}`);
    const fromGis = (method, path, actor = owner) => request(listener)[method](path)
      .set("Cookie", `dssAccessToken=${accessToken(actor)}`).set("Origin", origin);

    const manifest = await fetchModelManifest({ decisionModelsServiceBaseUrl: decisionModelsBase });
    const arasDefinition = manifest.models.find((item) => item.apiModelKey === "aras");
    expect(arasDefinition).toMatchObject({
      apiModelKey: "aras",
      modelKind: "issue",
      evaluationStructureKey: "alternativeCriteriaMatrix",
      apiEndpoint: { method: "POST", path: "/aras" },
      implementationStatus: "ready",
      publicUsable: true,
      usesCriteriaWeights: true,
      usesCriterionTypes: true,
      isMultiCriteria: true,
    });
    const arasModel = await createIssueModel(buildTechnicalPayload({
      manifest,
      manifestModel: arasDefinition,
      now: new Date(),
    }));
    const domain = await createExpressionDomainFixture({
      userId: owner._id,
      typeKey: "numericContinuous",
      definition: { min: 0, max: 5000 },
    });
    const initialDraft = await dss("post", `${drafts}/current`).send({}).expect(200);
    const draftId = initialDraft.body.data.id;
    const manualAlternative = { id: randomUUID(), name: "Manual alternative", description: "Synthetic ARAS fixture." };
    const manualCriterion = { id: randomUUID(), name: "Permitting readiness", type: "benefit", children: [] };
    const wizard = {
      draftVersion: 1,
      selectedModel: { _id: String(arasModel._id), apiModelKey: arasDefinition.apiModelKey, isMultiCriteria: arasDefinition.isMultiCriteria },
      alternatives: [manualAlternative],
      criteria: [manualCriterion],
      addedExperts: [expert.email],
    };
    const savedDraft = await dss("patch", `${drafts}/${draftId}`).send({
      version: initialDraft.body.data.version,
      operationId: randomUUID(),
      wizard,
    }).expect(200);

    const polygon = (x) => ({
      type: "Polygon",
      coordinates: [[[x, 35.195], [x + 0.01, 35.195], [x + 0.01, 35.205], [x, 35.205], [x, 35.195]]],
    });
    const projects = await Promise.all(["ARAS East synthetic", "ARAS West synthetic"].map((name) =>
      requireGis(owner, "/api/projects", { method: "POST", data: { name } }, 201)));
    const solarCriterionId = "solar-irradiation-mean-pvgis6-sarah3-optimal-2014-2024";
    const solarProduct = "pvgis6.annual_irradiation.sarah3.optimal_surface_tilt.2014-2024";
    const geometries = [];
    const solarSnapshots = [];
    for (const [index, project] of projects.entries()) {
      const geometry = await requireGis(owner, `/api/projects/${project.body.id}/geometries`, {
        method: "POST",
        data: { name: `ARAS parcel ${index + 1}`, geometry: polygon(24.795 + index * 0.02) },
      }, 201);
      geometries.push(geometry);
      const analysis = await requireGis(owner, "/api/solar/zonal-statistics", {
        method: "POST", data: { geometry: geometry.body.geometry, product_id: solarProduct },
      }, 200);
      const saved = await requireGis(owner,
        `/api/projects/${project.body.id}/geometries/${geometry.body.id}/solar-analyses`, {
          method: "POST",
          data: {
            geometry_revision: geometry.body.geometry_revision,
            product_id: solarProduct,
            execution_fingerprint: analysis.headers.get("x-solar-execution-fingerprint"),
          },
        }, 201);
      expect(saved.body.result).toEqual(analysis.body);
      solarSnapshots.push(saved.body);
    }
    const references = geometries.map((geometry) => ({
      projectId: geometry.body.project_id,
      geometryId: geometry.body.id,
      version: geometry.body.version,
      name: geometry.body.name,
      type: geometry.body.geometry.type,
    }));
    const selection = {
      step: 2,
      alternatives: references,
      criteria: [solarCriterionId, "geometry-area-ha"],
    };
    const selectedDraft = await fromGis("patch", `${drafts}/${draftId}`).send({
      version: savedDraft.body.data.version,
      operationId: randomUUID(),
      gis: selection,
    }).expect(200);
    const review = await fromGis("post", `${drafts}/${draftId}/preparation/review`)
      .send({ version: selectedDraft.body.data.version }).expect(200);
    expect(review.body.data.preview.solar_publication_eligibility).toMatchObject({ state: "eligible", eligible: true });
    const preparationFingerprint = review.body.data.preview.preparation_fingerprint;
    expect(preparationFingerprint).toMatch(/^[a-f0-9]{64}$/);
    const generatedSelection = await fromGis("post", `${drafts}/${draftId}/generate`).send({
      version: selectedDraft.body.data.version,
      mode: "append",
      preparationFingerprint,
    });
    expect(generatedSelection.status, JSON.stringify(generatedSelection.body)).toBe(200);
    const generatedDraft = (await dss("get", `${drafts}/${draftId}`).expect(200)).body.data;
    expect(generatedDraft.wizard.alternatives).toHaveLength(3);
    expect(generatedDraft.wizard.alternatives.filter(({ gisSource }) => gisSource?.provider === "cretevalley-gis")).toHaveLength(2);

    const solarCriterion = generatedDraft.wizard.criteria.find((item) => item.gisSource?.criterionId === solarCriterionId);
    const areaCriterion = generatedDraft.wizard.criteria.find((item) => item.gisSource?.criterionId === "geometry-area-ha");
    const manualWeightCriterion = generatedDraft.wizard.criteria.find((item) => item.id === manualCriterion.id);
    expect(solarCriterion).toBeDefined();
    expect(areaCriterion).toBeDefined();
    expect(manualWeightCriterion).toBeDefined();
    const criteria = generatedDraft.wizard.criteria.map((criterion) => ({
      ...criterion,
      type: criterion.id === solarCriterion.id ? "benefit"
        : criterion.id === areaCriterion.id ? "cost" : "benefit",
    }));
    const weightByCriterion = {
      [solarCriterion.id]: 0.5,
      [areaCriterion.id]: 0.3,
      [manualWeightCriterion.id]: 0.2,
    };
    const submission = buildCreateIssueInfo({
      selectedModelId: arasModel._id,
      globalDomainId: domain._id,
      addedExperts: [expert.email],
      alternatives: generatedDraft.wizard.alternatives,
      criteria,
      criteriaWeightingConfig: {
        mode: "creatorManual",
        payload: { weightsByCriterion: weightByCriterion },
      },
    });
    const prepared = await dss("patch", `${drafts}/${draftId}`).send({
      version: generatedDraft.version,
      operationId: randomUUID(),
      submission,
    }).expect(200);
    const created = await dss("post", "/api/issues").send({
      draftId,
      draftVersion: prepared.body.data.version,
    }).expect(201);
    const issueId = created.body.data.issueId;
    const issue = await Issue.findById(issueId).lean();
    expect(issue.apiModelKey).toBe("aras");
    const persistedSolar = issue.gisIntegration.criteria.find((item) => item.gisCriterionId === solarCriterionId);
    expect(persistedSolar.values).toHaveLength(3);
    expect(persistedSolar.values.every((item) => item.autoEvaluation === false)).toBe(true);
    const manualAlternativeDocument = await Alternative.findOne({ issue: issueId, name: manualAlternative.name }).lean();
    const manualSolarReference = persistedSolar.values.find((item) => String(item.alternative) === String(manualAlternativeDocument._id));
    expect(manualSolarReference).toMatchObject({ value: null, autoEvaluation: false });
    expect(manualSolarReference.provenance ?? null).toBeNull();
    const gisSolarReferences = persistedSolar.values.filter((item) => String(item.alternative) !== String(manualAlternativeDocument._id));
    expect(gisSolarReferences.map((item) => item.value).sort((a, b) => a - b))
      .toEqual(solarSnapshots.map(({ result }) => result.statistics.weighted_mean).sort((a, b) => a - b));
    expect(gisSolarReferences.every((item) => item.provenance?.kind === "solar_analysis_snapshot")).toBe(true);
    expect(gisSolarReferences.every((item) => item.provenance?.snapshotId)).toBe(true);

    const viewPath = `/api/dss/issues/${issueId}/alternatives`;
    const historyBeforeEvaluation = await requireGis(owner, viewPath, {}, 200);
    const historicalSolar = historyBeforeEvaluation.body.criteria.find((item) => item.criterionId === solarCriterionId);
    expect(historicalSolar.values.map((item) => item.value).sort((a, b) => a - b))
      .toEqual(solarSnapshots.map(({ result }) => result.statistics.weighted_mean).sort((a, b) => a - b));

    await Participation.updateOne({ issue: issueId, expert: expert._id }, { $set: { invitationStatus: "accepted" } });
    const alternatives = await Alternative.find({ issue: issueId }).sort({ position: 1, _id: 1 }).lean();
    const criteriaForEvaluation = await Criterion.find({ issue: issueId, isLeaf: true }).sort({ position: 1, _id: 1 }).lean();
    const manualValues = new Map([
      [solarCriterion.name, [2300, 2500, 2700]],
      [areaCriterion.name, [400, 300, 200]],
      [manualWeightCriterion.name, [3, 5, 7]],
    ]);
    const submittedMatrix = Object.fromEntries(alternatives.map((alternative, row) => [
      String(alternative._id),
      Object.fromEntries(criteriaForEvaluation.map((criterion) => {
        const values = manualValues.get(criterion.name);
        expect(values, `Synthetic expert values are defined for ${criterion.name}.`).toBeDefined();
        return [String(criterion._id), values[row]];
      })),
    ]));
    const evalPath = `/api/issues/${issueId}/evaluations/alternativeEvaluation`;
    const evaluationView = await dss("get", evalPath, expert).expect(200);
    expect(evaluationView.body.data.payload).toBeDefined();
    const evaluationSubmitted = await dss("post", `${evalPath}/submit`, expert)
      .send({ payload: submittedMatrix }).expect(200);
    expect(evaluationSubmitted.body.data.completed).toBe(true);
    const computed = await dss("post", `${evalPath}/compute`).send({}).expect(200);
    expect(computed.body.data.result.rankedAlternatives).toHaveLength(3);
    const stage = await IssueStageResult.findOne({ issue: issueId, stage: "alternativeEvaluation", consensusPhase: 0 }).lean();
    expect(stage.result.modelExecution).toMatchObject({
      kind: "decisionModelsService", apiModelKey: "aras", apiEndpointPath: "/aras",
    });
    expect(stage.result.rawOutput.collective_matrix).toEqual(alternatives.map((alternative) =>
      criteriaForEvaluation.map((criterion) => submittedMatrix[String(alternative._id)][String(criterion._id)])));
    expect(stage.result.rawOutput.matrix_used).toEqual(stage.result.rawOutput.collective_matrix);
    const persistedIssue = await Issue.findById(issueId).lean();
    const weights = criteriaForEvaluation.map((criterion) => persistedIssue.modelParameters.weights[String(criterion._id)]);
    const directions = criteriaForEvaluation.map((criterion) => criterion.type === "cost" ? "min" : "max");
    expect(weights.reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1, 12);
    const independent = independentArasReference(stage.result.rawOutput.matrix_used, weights, directions);
    const modelScores = stage.result.rawOutput.collective_scores;
    expect(modelScores).toHaveLength(independent.scores.length);
    modelScores.forEach((score, index) => expect(score).toBeCloseTo(independent.scores[index], 10));
    const expectedRanking = [...independent.scores.keys()].sort((left, right) => independent.scores[right] - independent.scores[left]);
    expect(stage.result.rawOutput.collective_ranking).toEqual(expectedRanking);
    expect(stage.result.standardResult.rankedAlternatives.map(({ alternativeId }) => alternativeId))
      .toEqual(expectedRanking.map((index) => String(alternatives[index]._id)));

    const historyAfterEvaluation = await requireGis(owner, viewPath, {}, 200);
    const historicalSolarAfter = historyAfterEvaluation.body.criteria.find((item) => item.criterionId === solarCriterionId);
    expect(historicalSolarAfter.values.map((item) => item.value).sort((a, b) => a - b))
      .toEqual(solarSnapshots.map(({ result }) => result.statistics.weighted_mean).sort((a, b) => a - b));
    const solarHistoryDetails = await Promise.all(historyAfterEvaluation.body.alternatives.map(({ id }) =>
      requireGis(owner, `${viewPath}/${id}`, {}, 200)));
    expect(solarHistoryDetails.flatMap(({ body }) => body.solarAnalysisSnapshots).map((snapshot) => snapshot.snapshot_id).sort())
      .toEqual(solarSnapshots.map(({ id }) => id).sort());

    if (process.env.C61_ARAS_EVIDENCE_FILE) {
      writeFileSync(process.env.C61_ARAS_EVIDENCE_FILE, JSON.stringify({
        issueId,
        model: {
          apiModelKey: arasDefinition.apiModelKey,
          endpoint: arasDefinition.apiEndpoint,
          structure: arasDefinition.evaluationStructureKey,
          status: arasDefinition.implementationStatus,
          expressionDomains: arasDefinition.supportedExpressionDomains.map(({ typeKey }) => typeKey),
        },
        criteria: criteriaForEvaluation.map((criterion, index) => ({
          name: criterion.name,
          direction: directions[index],
          weight: weights[index],
        })),
        frozenSolarReferences: gisSolarReferences.map((item) => ({
          value: item.value,
          autoEvaluation: item.autoEvaluation,
          snapshotId: item.provenance.snapshotId,
        })),
        manualSolarReference: { value: manualSolarReference.value, autoEvaluation: manualSolarReference.autoEvaluation },
        submittedMatrix: stage.result.rawOutput.collective_matrix,
        arasScores: modelScores,
        independentScores: independent.scores,
        rankedAlternativeNames: stage.result.standardResult.rankedAlternatives.map(({ name }) => name),
      }, null, 2));
    }
  }, 180_000);
});
