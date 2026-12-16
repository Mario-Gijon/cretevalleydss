// Public API validation against the isolated OBJ.04 stack. Creates synthetic data only.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import mongoose from "mongoose";
import { connectDB } from "../database/db.js";
import { User } from "../models/Users.js";
import { ExpressionDomain } from "../models/ExpressionDomain.js";
import { IssueModel } from "../models/IssueModels.js";
import { Issue } from "../models/Issues.js";
import { IssueStageResult } from "../models/IssueStageResults.js";
import { IssueEvaluation } from "../models/IssueEvaluations.js";
import { createAuthenticatedSession } from "../services/authSession.service.js";
import { getOrderedAlternativesDb, getOrderedLeafCriteriaDb } from "../modules/issues/shared/ordering.js";

assert.equal(process.env.E2E_ISOLATED_STACK, "true");
assert.equal(process.env.MONGODB_URI, "mongodb://mongo-e2e:27017/?replicaSet=rs0");
assert.equal(process.env.MONGODB_DB_NAME, "cretevalley_obj04");
assert.equal(process.env.GIS_SERVICE_URL, "http://gis-backend-e2e:7200");
assert.equal(process.env.DISABLE_OUTBOUND_EMAILS, "true");
assert.equal(process.env.OBJECTIVE_DECISION_V2_ENABLED, "true");

const dssBase = "http://backend-e2e:5000";
const gisBase = "http://gis-backend-e2e:7200";
const checkpointPath = "/tmp/obj04-validation-state.json";
const checkpoint = process.env.OBJ04_RESUME === "true" && existsSync(checkpointPath)
  ? JSON.parse(readFileSync(checkpointPath, "utf8")) : null;
const stamp = checkpoint?.stamp ?? randomUUID().slice(0, 8);
const log = (message) => console.error("OBJ04 " + message);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const tokens = new Map();

async function call(base, actor, path, { method = "GET", data, expected = [200] } = {}) {
  const token = tokens.get(String(actor._id));
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(base === gisBase ? { Cookie: "dssAccessToken=" + token.accessToken }
        : { Authorization: "Bearer " + token.accessToken }),
      Origin: process.env.GIS_FRONTEND_URL,
      ...(data !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
  });
  const body = await response.json().catch(() => null);
  assert.ok(expected.includes(response.status), method + " " + path + " returned " + response.status + " " + JSON.stringify(body));
  return body;
}
const gis = (actor, path, options) => call(gisBase, actor, path, options);
const dss = (actor, path, options) => call(dssBase, actor, path, options);
const post = (data, expected = [200]) => ({ method: "POST", data, expected });

async function main() {
  await connectDB();
  const users = [];
  for (const [index, role] of ["owner", "expert", "stranger"].entries()) {
    const user = checkpoint ? await User.findById(checkpoint.users[index])
      : await User.create({ name: "OBJ04 " + role, university: "Synthetic",
        email: "obj04-" + role + "-" + stamp + "@example.com", password: "Abc123", accountConfirm: true });
    assert.ok(user, "Synthetic user checkpoint is missing");
    const session = await createAuthenticatedSession({ userId: user._id, role: user.role ?? "user",
      authVersion: Number(user.authVersion ?? 0) });
    tokens.set(String(user._id), session);
    users.push(user);
  }
  const [owner, expert, stranger] = users;
  const domain = checkpoint ? await ExpressionDomain.findById(checkpoint.domain)
    : await ExpressionDomain.create({ owner: owner._id, name: "OBJ04 interval " + stamp,
      typeKey: "numericContinuous", definition: { min: 0, max: 1 } });
  assert.ok(domain);
  const model = await IssueModel.findOne({ apiModelKey: "topsis", modelKind: "issue" }).lean();
  assert.ok(model?.objectiveValueCapabilities?.executionEnabled, "Isolated TOPSIS capability must be enabled");
  const incompatible = await IssueModel.findOne({ modelKind: "issue", apiModelKey: { $ne: "topsis" } }).lean();
  assert.ok(incompatible, "An incompatible model must exist");
  log("synthetic users, interval and catalog verified");

  let project, draft, recovered;
  if (!checkpoint) {
    project = await gis(owner, "/api/projects", post({ name: "OBJ04 " + stamp }, [201]));
    const geometries = [];
    for (let i = 0; i < 3; i++) {
      const x = 24.6 + i * 0.03;
      const d = 0.006 + i * 0.002;
      const geometry = { type: "Polygon", coordinates: [[[x, 35.195], [x + d, 35.195],
        [x + d, 35.195 + d], [x, 35.195 + d], [x, 35.195]]] };
      const saved = await gis(owner, "/api/projects/" + project.id + "/geometries",
        post({ name: "OBJ04 parcel " + (i + 1), geometry }, [201]));
      geometries.push(saved);
      const base = "/api/projects/" + project.id + "/geometries/" + saved.id;
      const job = await gis(owner, base + "/analysis/jobs", post({ geometry_revision: saved.geometry_revision }, [200, 202]));
      let status = job;
      const deadline = Date.now() + 240000;
      while (status.status !== "completed" && status.status !== "failed" && Date.now() < deadline) {
        await sleep(750);
        status = await gis(owner, "/api/analysis/jobs/" + job.analysis_id);
      }
      assert.equal(status.status, "completed", JSON.stringify(status.error ?? status));
      const result = await gis(owner, "/api/analysis/jobs/" + job.analysis_id + "/result");
      await gis(owner, base + "/analyses", post({ analysis_id: job.analysis_id,
        geometry_revision: saved.geometry_revision, execution_fingerprint: result.execution_fingerprint }, [201]));
      log("terrain snapshot " + (i + 1) + "/3 saved");
    }

    const drafts = "/api/auth/gis/drafts";
    draft = (await dss(owner, drafts + "/current", post({}))).data;
    draft = (await dss(owner, drafts + "/" + draft.id, { method: "PATCH", data: {
      version: draft.version, operationId: randomUUID(), gis: { step: 2,
        alternatives: geometries.map((g) => ({ projectId: g.project_id, geometryId: g.id,
          version: g.version, name: g.name, type: g.geometry.type })),
        criteria: ["geometry-area-ha", "geometry-perimeter-m", "elevation-mean-m"],
      },
    }})).data;
    const review = (await dss(owner, drafts + "/" + draft.id + "/preparation/review", post({ version: draft.version }))).data;
    assert.equal(review.preview.objective_publication_eligibility.eligible, true);
    draft = (await dss(owner, drafts + "/" + draft.id + "/generate", post({ version: draft.version,
      mode: "append", preparationFingerprint: review.preview.preparation_fingerprint }))).data;
    recovered = (await dss(owner, drafts + "/" + draft.id)).data;
    assert.deepEqual(recovered.wizard, draft.wizard);
    writeFileSync(checkpointPath, JSON.stringify({ stamp, users: users.map((u) => String(u._id)),
      domain: String(domain._id), projectId: project.id, draftId: draft.id }), { mode: 0o600 });
  } else {
    project = { id: checkpoint.projectId };
    draft = { id: checkpoint.draftId };
    recovered = (await dss(owner, "/api/auth/gis/drafts/" + draft.id)).data;
  }
  const drafts = "/api/auth/gis/drafts";
  await dss(stranger, drafts + "/" + draft.id, { expected: [404] });
  const alternatives = recovered.wizard.alternatives;
  const baseCriteria = recovered.wizard.criteria;
  assert.equal(alternatives.length, 3);
  assert.equal(baseCriteria.length, 3);
  const criterionIds = baseCriteria.map((c) => c.id);
  const weights = Object.fromEntries(criterionIds.map((id) => [id, 1 / criterionIds.length]));
  const criteria = (modes = ["objective", "objective", "objective"]) => baseCriteria.map((c, i) => {
    const { gisEvaluationMode: _legacy, ...rest } = c;
    return { ...rest, type: i === 1 ? "cost" : "benefit", evaluationMode: modes[i] };
  });
  const info = (name, overrides = {}) => ({
    inputContractVersion: 2, issueName: "OBJ04 " + name + " " + stamp,
    issueDescription: "Synthetic isolated validation", selectedModelId: String(model._id),
    alternatives, criteria: criteria(), addedExperts: [],
    criteriaWeightingConfig: { mode: "creatorManual", payload: { weightsByCriterion: weights } },
    ...overrides,
  });
  async function create(input) {
    if (checkpoint) {
      const existing = await Issue.findOne({ ownerId: owner._id, name: input.issueName }).lean();
      if (existing) return existing;
    }
    await dss(owner, "/api/issues", post({ issueInfo: input }, [201]));
    const issue = await Issue.findOne({ name: input.issueName }).lean();
    assert.ok(issue);
    return issue;
  }
  async function context(issue) {
    const [alts, leaves] = await Promise.all([
      getOrderedAlternativesDb({ issueId: issue._id, issueDoc: issue }),
      getOrderedLeafCriteriaDb({ issueId: issue._id, issueDoc: issue,
        select: "_id name type isLeaf parentCriterion evaluationMode" }),
    ]);
    return { alts, leaves };
  }
  async function finish(issue) {
    const savedStage = issue.active === false
      ? await IssueStageResult.findOne({ issue: issue._id, stage: "alternativeEvaluation", consensusPhase: 0 }).lean()
      : null;
    const result = savedStage?.result?.standardResult
      ?? (await dss(owner, "/api/issues/" + issue._id + "/evaluations/alternativeEvaluation/compute", post({}))).data.result;
    assert.equal(result.rankedAlternatives.length, 3);
    const stage = await IssueStageResult.findOne({ issue: issue._id, stage: "alternativeEvaluation", consensusPhase: 0 }).lean();
    assert.ok(stage?.result?.standardResult);
    const finished = await dss(owner, "/api/issues/finished/" + issue._id);
    assert.ok(finished.data);
    if (issue.inputContractVersion === 2) {
      const current = await Issue.findById(issue._id).lean();
      const { alts, leaves } = await context(current);
      const collective = stage.result.standardResult.collectiveEvaluations;
      const rows = alts.map((alt) => leaves.map((leaf) => collective[String(alt._id)][String(leaf._id)]));
      const weights = leaves.map((leaf) => current.modelParameters.weights[String(leaf._id)]);
      const norms = leaves.map((_, j) => Math.sqrt(rows.reduce((sum, row) => sum + row[j] ** 2, 0)));
      const weighted = rows.map((row) => row.map((value, j) => norms[j] ? value / norms[j] * weights[j] : 0));
      const best = leaves.map((leaf, j) => (leaf.type === "benefit" ? Math.max : Math.min)(...weighted.map((r) => r[j])));
      const worst = leaves.map((leaf, j) => (leaf.type === "benefit" ? Math.min : Math.max)(...weighted.map((r) => r[j])));
      for (let i = 0; i < alts.length; i++) {
        const distance = (ideal) => Math.sqrt(weighted[i].reduce((sum, value, j) => sum + (value - ideal[j]) ** 2, 0));
        const positive = distance(best), negative = distance(worst);
        const expected = positive + negative ? negative / (positive + negative) : 0.5;
        const ranked = result.rankedAlternatives.find((item) => item.alternativeId === String(alts[i]._id));
        assert.ok(Math.abs(ranked.score - expected) < 1e-12, "Independent TOPSIS score mismatch");
        leaves.forEach((leaf, j) => {
          if (leaf.evaluationMode !== "objective") return;
          const source = current.gisIntegration.criteria.find((c) => String(c.criterion) === String(leaf._id));
          const cell = source.values.find((c) => String(c.alternative) === String(alts[i]._id));
          assert.equal(rows[i][j], cell.evaluationValue);
        });
      }
    }
    return { result, stage };
  }
  async function submit(issue, user, values) {
    if (issue.active === false) return;
    const { alts, leaves } = await context(issue);
    const expertLeaves = leaves.filter((c) => c.evaluationMode !== "objective");
    const payload = Object.fromEntries(alts.map((a, i) => [String(a._id),
      Object.fromEntries(expertLeaves.map((c, j) => [String(c._id), values[i][j]]))]));
    const path = "/api/issues/" + issue._id + "/evaluations/alternativeEvaluation";
    const existing = (await dss(user, path)).data;
    if (existing.completed) return { payload: existing.payload, path };
    await dss(user, path + "/send", post({ payload }));
    const restored = await dss(user, path);
    assert.deepEqual(restored.data.payload, payload);
    await dss(user, path + "/submit", post({ payload }));
    return { payload, path };
  }
  const objective = await create(info("A objective"));
  const a = await finish(objective);
  assert.equal(a.stage.result.standardResult.rankedAlternatives.length, 3);
  assert.equal(await IssueEvaluation.countDocuments({ issue: objective._id }), 0);
  const gisView = await gis(owner, "/api/dss/issues/" + objective._id + "/alternatives");
  assert.equal(gisView.decisionResult.ranking.length, 3);
  assert.equal(gisView.decisionResult.criteria.length, 3);
  await gis(stranger, "/api/dss/issues/" + objective._id + "/alternatives", { expected: [403, 404] });
  log("A objective created, resolved, retrieved and published");

  const mixed = await create(info("B mixed", { criteria: criteria(["objective", "objective", "expert"]),
    addedExperts: [owner.email, expert.email], expressionDomainConfig: { mode: "global", globalDomainId: String(domain._id) } }));
  const mixedContext = await context(mixed);
  const expertId = String(mixedContext.leaves.find((c) => c.evaluationMode === "expert")._id);
  const objectiveId = String(mixedContext.leaves.find((c) => c.evaluationMode === "objective")._id);
  const mixedPath = "/api/issues/" + mixed._id + "/evaluations/alternativeEvaluation";
  if (mixed.active) await dss(stranger, mixedPath, { expected: [403, 404] });
  const incomplete = Object.fromEntries(mixedContext.alts.map((alt) => [String(alt._id), {}]));
  await dss(owner, mixedPath + "/submit", { ...post({ payload: incomplete }), expected: [400, 422] });
  const tampered = Object.fromEntries(mixedContext.alts.map((alt) => [String(alt._id), { [expertId]: 0.5, [objectiveId]: 999 }]));
  await dss(owner, mixedPath + "/submit", { ...post({ payload: tampered }), expected: [400, 422] });
  const changedUnit = structuredClone(tampered);
  for (const row of Object.values(changedUnit)) row[objectiveId] = { value: 1, unit: "km" };
  await dss(owner, mixedPath + "/submit", { ...post({ payload: changedUnit }), expected: [400, 422] });
  const changedId = Object.fromEntries(mixedContext.alts.map((alt) => [String(alt._id), { unknown: 0.5 }]));
  await dss(owner, mixedPath + "/submit", { ...post({ payload: changedId }), expected: [400, 422] });
  await submit(mixed, owner, [[0.2], [0.6], [0.9]]);
  await dss(expert, "/api/issues/" + mixed._id + "/invitation-response", post({ action: "accepted" }));
  await submit(mixed, expert, [[0.8], [0.4], [0.3]]);
  const b = await finish(mixed);
  assert.ok(b.stage.result.standardResult);
  for (const [i, alt] of mixedContext.alts.entries()) {
    const expected = ([0.2, 0.6, 0.9][i] + [0.8, 0.4, 0.3][i]) / 2;
    assert.ok(Math.abs(b.stage.result.standardResult.collectiveEvaluations[String(alt._id)][expertId] - expected) < 1e-12);
  }
  await gis(owner, "/api/dss/issues/" + mixed._id + "/alternatives");
  log("B mixed two-expert evaluation, validation and resolution verified");

  const weighted = await create(info("C expert weighting", { addedExperts: [owner.email],
    criteriaWeightingConfig: { mode: "expertManual" } }));
  if (weighted.currentStage === "criteriaWeighting") {
    const wContext = await context(weighted);
    const weightsByCriterion = Object.fromEntries(wContext.leaves.map((c) => [String(c._id), 1 / wContext.leaves.length]));
    const weightingPath = "/api/issues/" + weighted._id + "/evaluations/criteriaWeighting";
    await dss(owner, weightingPath);
    await dss(owner, weightingPath + "/submit", post({ payload: { weightsByCriterion } }));
    await dss(owner, weightingPath + "/compute", post({}));
  }
  await finish(weighted);
  log("C expert weighting completed without alternative preferences");

  const expertOnly = await create(info("D expert", { criteria: criteria(["expert", "expert", "expert"]),
    addedExperts: [owner.email], expressionDomainConfig: { mode: "global", globalDomainId: String(domain._id) } }));
  await submit(expertOnly, owner, [[0.2, 0.4, 0.6], [0.5, 0.5, 0.5], [0.8, 0.3, 0.7]]);
  await finish(expertOnly);
  log("D expert-only with GIS references resolved");

  const manual = { id: randomUUID(), name: "Unmeasured manual", description: "" };
  await dss(owner, "/api/issues", { ...post({ issueInfo: info("E missing", {
    alternatives: [...alternatives, manual] }) }), expected: [400, 422] });
  const wrongRef = structuredClone(criteria());
  wrongRef[0].gisSource.criterionId = "geometry-nonexistent";
  await dss(owner, "/api/issues", { ...post({ issueInfo: info("H reference", { criteria: wrongRef }) }), expected: [400, 422] });
  await dss(owner, "/api/issues", { ...post({ issueInfo: info("H model", { selectedModelId: String(incompatible._id) }) }), expected: [400, 422] });
  await dss(owner, "/api/issues", { ...post({ issueInfo: info("H version", { inputContractVersion: 99 }) }), expected: [400, 422] });
  log("E/H missing sources, incompatible model, version and unauthorized access rejected");

  const ids = ["a", "b", "c"];
  const columns = [[2, 2, 1], [9, 9, 9], [0, 0, 0], [1, 1, 7]];
  const dmsRequest = {
    context: { issue: { inputContractVersion: 2 },
      alternatives: ids.map((id) => ({ id, name: id })),
      criteria: columns.map((col, j) => ({ id: "c" + j, name: "C" + j, type: "benefit",
        evaluationMode: "objective", objectiveValues: Object.fromEntries(ids.map((id, i) => [id, col[i]])) })) },
    modelParameters: { weights: { c0: 0.4, c1: 0.3, c2: 0.3, c3: 0 } }, evaluations: [],
  };
  const dmsResponse = await fetch("http://decision-models-service-e2e:7000/topsis", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dmsRequest),
  });
  const dmsResult = await dmsResponse.json();
  assert.equal(dmsResult.success, true);
  assert.deepEqual(dmsResult.data.rankedAlternatives.map((a) => [a.rank, a.score]), [[1, 1], [1, 1], [3, 0]]);
  dmsRequest.context.criteria.forEach((c) => { c.objectiveValues = { a: 0, b: 0, c: 0 }; });
  const tied = await (await fetch("http://decision-models-service-e2e:7000/topsis", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dmsRequest),
  })).json();
  assert.deepEqual(tied.data.rankedAlternatives.map((a) => [a.rank, a.score]), [[1, 0.5], [1, 0.5], [1, 0.5]]);
  log("F constant, zero, partial and complete ties verified against real DMS");

  const legacyCriteria = [{ id: randomUUID(), name: "Traditional", type: "benefit", children: [] }];
  const legacyAlternatives = [1, 2, 3].map((n) => ({ id: randomUUID(), name: "Legacy " + n, description: "" }));
  const legacy = await create({
    issueName: "OBJ04 G legacy " + stamp, issueDescription: "Synthetic historical contract",
    selectedModelId: String(model._id), alternatives: legacyAlternatives, criteria: legacyCriteria,
    addedExperts: [owner.email], expressionDomainConfig: { mode: "global", globalDomainId: String(domain._id) },
    criteriaWeightingConfig: { mode: "creatorManual", payload: { weightsByCriterion: { [legacyCriteria[0].id]: 1 } } },
  });
  await submit(legacy, owner, [[0.2], [0.5], [0.8]]);
  await finish(legacy);
  const legacyGisCriteria = baseCriteria.map((c) => ({ ...c, gisEvaluationMode: "expert" }));
  const legacyGis = await create({
    issueName: "OBJ04 G legacy GIS " + stamp, issueDescription: "Synthetic historical GIS contract",
    selectedModelId: String(model._id), alternatives, criteria: legacyGisCriteria,
    addedExperts: [owner.email], expressionDomainConfig: { mode: "global", globalDomainId: String(domain._id) },
    criteriaWeightingConfig: { mode: "creatorManual", payload: { weightsByCriterion: weights } },
  });
  await submit(legacyGis, owner, [[0.2, 0.4, 0.6], [0.5, 0.5, 0.5], [0.8, 0.3, 0.7]]);
  await finish(legacyGis);
  const legacyView = await gis(owner, "/api/dss/issues/" + legacyGis._id + "/alternatives");
  assert.equal(legacyView.decisionResult, undefined);
  log("G legacy issue and historical result resolved");

  console.log(JSON.stringify({ projectId: project.id,
    issues: { objective: String(objective._id), mixed: String(mixed._id), weighted: String(weighted._id),
      expert: String(expertOnly._id), legacy: String(legacy._id) }, draftId: draft.id }));
}
main().catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(async () => { await mongoose.disconnect(); });
