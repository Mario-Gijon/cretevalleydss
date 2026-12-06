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

describe.skipIf(!enabled)("DSS–GIS over HTTP with isolated MongoDB and PostGIS", () => {
  setupMongoDbTestHooks();
  let listener;
  beforeAll(async () => {
    const target = new URL(gisBase);
    if (target.hostname !== "127.0.0.1" || !target.port || target.port === "7200"
      || process.env.GIS_SERVICE_URL !== gisBase || !process.env.GIS_SERVICE_TOKEN
      || process.env.DISABLE_OUTBOUND_EMAILS !== "true"
      || !decisionModelsBase || process.env.DECISION_MODELS_SERVICE_BASE_URL !== decisionModelsBase
      || new URL(decisionModelsBase).hostname !== "127.0.0.1") {
      throw new Error("The integration test requires disposable loopback GIS and decision-model services, plus disabled mail.");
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

    const polygon = (x) => ({ type: "Polygon", coordinates: [[[x, 35], [x + 0.01, 35], [x + 0.01, 35.01], [x, 35]]] });
    const projects = [];
    for (const name of ["East", "West"]) {
      const project = await requireGis(owner, "/api/projects", { method: "POST", data: { name } }, 201);
      projects.push(project);
    }
    const geometries = [];
    const geometryProjectIndexes = [0, 1, 1];
    for (const [index, projectIndex] of geometryProjectIndexes.entries()) {
      geometries.push(await requireGis(owner, `/api/projects/${projects[projectIndex].body.id}/geometries`, {
        method: "POST", data: {
          name: ["Parcel East", "Parcel West", "Parcel West 2"][index],
          geometry: polygon(24.6 + index * 0.03),
        },
      }, 201));
    }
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
      }), criteria: ["geometry-area-ha", "elevation-mean-m"] },
    }, 200);
    const pointCells = coverage.body.alternatives.find(({ geometryId }) => geometryId === discardedPoint.body.id).cells;
    expect(pointCells.every(({ value, status }) => value === null && status === "incompatible")).toBe(true);
    const areaCells = coverage.body.alternatives.find(({ geometryId }) => geometryId === geometries[0].body.id).cells;
    expect(areaCells).toEqual([
      expect.objectContaining({ unit: "ha", status: "available", value: expect.any(Number) }),
      expect.objectContaining({ unit: "m", status: "pending", value: null }),
    ]);
    const traditionalSelection = {
      step: 2, alternatives: [...geometries].reverse().map(reference),
      criteria: ["geometry-area-ha", "elevation-mean-m"],
    };
    const selection = await fromGis("patch", `${drafts}/${draftId}`).send({
      version: save.body.data.version, operationId: randomUUID(), gis: traditionalSelection,
    }).expect(200);
    expect((await fromGis("get", `${drafts}/${draftId}`).expect(200)).body.data.gis).toEqual(traditionalSelection);
    const traditionalGenerated = await fromGis("post", `${drafts}/${draftId}/generate`).send({
      version: selection.body.data.version, mode: "append",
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
    const reviewedSolar = exactReview.body.data.preview.alternatives.flatMap(({ cells }) => cells)
      .filter((cell) => cell.criterion_id === solarCriterion);
    expect(reviewedSolar).toHaveLength(3);
    expect(reviewedSolar.every((cell) => cell.evaluation_eligible && cell.value === cell.evaluation_value)).toBe(true);
    expect(reviewedSolar.map((cell) => cell.evaluation_value).sort((a, b) => a - b))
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
    expect(await Issue.countDocuments()).toBe(0);
    expect(await Notification.countDocuments()).toBe(0);

    const result = (await dss("get", `${drafts}/${draftId}`).expect(200)).body.data;
    const publicationDocumentsStarted = performance.now();
    const publicationDocuments = await Promise.all([...new Set(result.gis.alternatives.map(({ publicationId }) => publicationId))]
      .map((publicationId) => requireGis(owner, `/api/objective-comparison-publications/${publicationId}`, {}, 200)));
    c6Evidence.publicationReadMs = performance.now() - publicationDocumentsStarted;
    c6Evidence.publicationJsonBytes = publicationDocuments.reduce((sum, item) => sum + Buffer.byteLength(JSON.stringify(item.body)), 0);
    expect(result.wizard.alternatives).toHaveLength(4);
    expect(result.wizard.alternatives[0].name).toBe("Manual alternative");
    expect(result.wizard.selectedModel).toEqual(wizard.selectedModel);
    expect(result.wizard.criteria).toHaveLength(4);
    const solarWizardCriterion = result.wizard.criteria.find((item) => item.gisSource?.criterionId === solarCriterion);
    expect(solarWizardCriterion).toBeDefined();
    expect(solarWizardCriterion.gisSource.cellSources).toHaveLength(3);
    expect(result.wizard.alternatives.filter(({ gisSource }) => gisSource?.provider === "cretevalley-gis")).toHaveLength(3);
    const independent = await requireGis(owner, `${firstProject}/objective-comparison/publications`, {}, 200);
    expect(independent.body.items).toEqual([]);

    const submissionCriteria = result.wizard.criteria.map((criterion) => ({
      ...criterion,
      type: criterion.gisSource?.criterionId === "elevation-mean-m" ? "cost" : criterion.type,
    }));
    const solarWeightCriterion = submissionCriteria.find((item) => item.gisSource?.criterionId === solarCriterion);
    const areaWeightCriterion = submissionCriteria.find((item) => item.gisSource?.criterionId === "geometry-area-ha");
    const elevationWeightCriterion = submissionCriteria.find((item) => item.gisSource?.criterionId === "elevation-mean-m");
    const manualWeightCriterion = submissionCriteria.find((item) => !item.gisSource);
    const expectedWeightsByDraftCriterion = {
      [solarWeightCriterion.id]: 0.5,
      [areaWeightCriterion.id]: 0.2,
      [elevationWeightCriterion.id]: 0.15,
      [manualWeightCriterion.id]: 0.15,
    };
    const submission = buildCreateIssueInfo({
      selectedModelId: model._id,
      globalDomainId: domain._id,
      addedExperts: [expert.email],
      alternatives: result.wizard.alternatives,
      criteria: submissionCriteria,
      criteriaWeightingConfig: {
        mode: "creatorManual",
        payload: { weightsByCriterion: expectedWeightsByDraftCriterion },
      },
    });
    const prepared = await dss("patch", `${drafts}/${draftId}`).send({
      version: result.version, operationId: randomUUID(), submission,
    }).expect(200);
    expect(prepared.body.data.generatedSelectionCurrent).toBe(false);
    const finish = () => dss("post", "/api/issues").send({ draftId, draftVersion: prepared.body.data.version });
    const issueGenerationStarted = performance.now();
    const created = await finish();
    c6Evidence.issueGenerationMs = performance.now() - issueGenerationStarted;
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect((await finish().expect(201)).body.data).toEqual(created.body.data);
    expect(await Issue.countDocuments()).toBe(1);
    expect(await Notification.countDocuments({ type: "invitation" })).toBe(1);
    const issueId = created.body.data.issueId;
    const issue = await Issue.findById(issueId).lean();
    const persistedSolar = issue.gisIntegration.criteria.find((item) => item.gisCriterionId === solarCriterion);
    expect(persistedSolar.values).toHaveLength(4);
    expect(persistedSolar.values.filter((item) => item.autoEvaluation)).toHaveLength(3);
    expect(persistedSolar.values.find((item) => !item.autoEvaluation)).toMatchObject({ alternative: expect.anything(), value: null });
    expect(persistedSolar.values.filter((item) => item.autoEvaluation).map((item) => item.value).sort((a, b) => a - b))
      .toEqual(savedSolar.map(({ result }) => result.statistics.weighted_mean).sort((a, b) => a - b));
    expect(persistedSolar.values.filter((item) => item.autoEvaluation).every((item) => item.provenance.rasterResolutionDegrees > 0)).toBe(true);
    expect(persistedSolar.values.filter((item) => item.autoEvaluation).every((item) => !Object.hasOwn(item.provenance, "resolutionM"))).toBe(true);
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
    expect(snapshot.criteria.find((item) => item.criterionId === "elevation-mean-m").values.every((item) => item.value === null)).toBe(true);
    expect(snapshot.criteria.find((item) => item.criterionId === "geometry-area-ha").values.every((item) => item.value > 0 && item.unit === "ha")).toBe(true);
    const historyReadStarted = performance.now();
    const frozenSolarDetails = await Promise.all(snapshot.alternatives.map(({ id }) =>
      requireGis(owner, `${viewPath}/${id}`, {}, 200)));
    c6Evidence.historicalSnapshotReadMs = performance.now() - historyReadStarted;
    const frozenSolarSnapshots = frozenSolarDetails.flatMap(({ body }) => body.solarAnalysisSnapshots);
    expect(frozenSolarSnapshots).toHaveLength(3);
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
        const base = gisCriterion?.gisCriterionId === solarCriterion ? 1800
          : gisCriterion?.gisCriterionId === "geometry-area-ha" ? 10
            : gisCriterion?.gisCriterionId === "elevation-mean-m" ? 8
              : 6;
        return [String(criterion._id), base + alternativeIndex];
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
    expect(await Issue.countDocuments()).toBe(1);
    expectSameFrozenSource((await requireGis(owner, viewPath, {}, 200)).body);
    if (process.env.C6_EVIDENCE_FILE) {
      writeFileSync(process.env.C6_EVIDENCE_FILE, JSON.stringify({
        alternatives: alternativesForEvaluation.map(({ name }) => name),
        criteria: criteriaForEvaluation.map(({ name, type }, index) => ({
          name, direction: directions[index], weight: exactWeights[index], type,
        })),
        matrix: stage.result.rawOutput.collective_matrix,
        pluginScores,
        independentScores,
        rankedAlternativeNames: stage.result.standardResult.rankedAlternatives.map(({ alternativeId }) =>
          alternativesForEvaluation.find((alternative) => String(alternative._id) === alternativeId)?.name),
        c6Evidence,
      }, null, 2));
    }
  }, 120_000);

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
    const solarCriterionId = "solar-irradiation-mean-pvgis6-sarah3-horizontal-2014-2024";
    const solarProduct = "pvgis6.annual_irradiation.sarah3.horizontal.2014-2024";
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
    await fromGis("post", `${drafts}/${draftId}/generate`).send({
      version: selectedDraft.body.data.version,
      mode: "append",
      preparationFingerprint,
    }).expect(200);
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
