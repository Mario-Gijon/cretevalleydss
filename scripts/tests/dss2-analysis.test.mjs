import test from "node:test";
import assert from "node:assert/strict";
import { buildRelationshipView, buildRelationshipViews, relationshipLeaders, relationshipNeighbors } from "../../Frontend/src/features/finishedIssueDialog/sections/resultsAnalysis/logic/alternativeRelationshipViews.js";
import { previewCriterionWeights, validSensitivityEntry, readSensitivityContract } from "../../Frontend/src/features/finishedIssueDialog/sections/resultsAnalysis/logic/sensitivityWeights.js";
import { buildSensitivitySeries } from "../../Frontend/src/features/finishedIssueDialog/sections/resultsAnalysis/logic/sensitivitySeries.js";
import { parseLabWeights } from "../../Frontend/src/features/finishedIssueDialog/sections/experimentalLab/labWeights.js";
import { buildWeightGrid, resolveLabVector, assertBaseToken, LAB_LIMITS } from "../../Backend/modules/issues/experimentalLab/weightContract.js";

function fixture(scoresByPhase, modelApiKey = "topsis") {
  const all = scoresByPhase.flat(), range = Math.max(...all) - Math.min(...all);
  const phases = scoresByPhase.map((scores, phase) => {
    const alternatives = scores.map((score, i) => ({ alternativeId: `id-${i}`, name: `Alternative ${i}`,
      rank: scores.filter((s) => s > score).length + 1, score }));
    const pairs = alternatives.flatMap((a, i) => alternatives.slice(i + 1).map((b) => ({
      leftAlternativeId: a.alternativeId, rightAlternativeId: b.alternativeId,
      relativeSeparation: range <= 1e-12 ? 0 : Math.abs(a.score - b.score) / range,
    })));
    return { phase, alternatives, pairs };
  });
  const phaseResults = phases.map((p) => ({ phase: p.phase, standardizedOutput: {
    rankedAlternatives: [...p.alternatives].reverse(),
  }, rawOutput: { numericEvidence: { version: 1, base: { alternativeIds: p.alternatives.map((a) => a.alternativeId) },
    scores: p.alternatives.map((a) => a.score) } } }));
  return { modelApiKey, phaseResults, genericAnalysis: { visualizations: [{ type: "alternativeRelationships", phases }] } };
}
const phasesOf = (e) => e.genericAnalysis.visualizations[0].phases;

test("distances use exact phase scores by ID and the execution-wide observed range", () => {
  const execution = fixture([[0.8, 0.8, 0.4], [1, 0.5, 0]]);
  const { map } = buildRelationshipView(phasesOf(execution)[0], execution);
  assert.equal(map.pairs.length, 3);
  assert.equal(map.pairs[0].absolute, 0);
  assert.equal(map.pairs[1].absolute, 0.4);
  assert.equal(map.pairs[1].relative, 0.4);
  assert.equal(relationshipNeighbors(map, "string:id-0")[0].other, "string:id-1");
  assert.equal(buildRelationshipViews(execution).length, 2);
});

test("equal scores, near-degenerate ranges, malformed evidence and variants stay honest", () => {
  const equal = fixture([[0.5, 0.5], [0.5, 0.5]]);
  const map = buildRelationshipViews(equal)[0].view.map;
  assert.equal(map.rangeZero, true);
  assert.equal(map.pairs[0].relative, 0);
  const tiny = fixture([[0.5, 0.5 + 1e-13]]);
  assert.equal(buildRelationshipViews(tiny)[0].view.map.rangeDegenerate, true);
  const invalid = fixture([[0.6, 0.4]]);
  invalid.phaseResults[0].rawOutput.numericEvidence.scores[0] = 0.1;
  assert.equal(buildRelationshipViews(invalid)[0].view.map, null);
  const variant = fixture([[0.6, 0.4]], "topsis_2tuple");
  assert.ok(buildRelationshipViews(variant)[0].view.matrix);
  assert.equal(buildRelationshipViews(variant)[0].view.map, null);
  const missing = fixture([[0.6, 0.4, 0.2]]);
  phasesOf(missing)[0].pairs.pop();
  assert.equal(buildRelationshipViews(missing)[0].view.matrix.hasMissingPairs, true);
  assert.equal(buildRelationshipViews(missing)[0].view.map, null);
});

test("equal top scores use a deterministic ID even when ranks are ordinal", () => {
  const leaders = relationshipLeaders({ alternatives: [
    { key: "string:b", rank: 1, score: .8 }, { key: "string:a", rank: 2, score: .8 },
    { key: "string:c", rank: 3, score: .2 },
  ] });
  assert.deepEqual(leaders.map((a) => a.key), ["string:a", "string:b"]);
});

test("larger matrices retain all pair distances", () => {
  for (const n of [2, 3, 5, 10, 30, 40]) {
    const e = fixture([Array.from({ length: n }, (_, i) => i / (n - 1))]);
    assert.equal(buildRelationshipViews(e)[0].view.map.pairs.length, n * (n - 1) / 2);
  }
});

test("sensitivity keeps exact scores, proportional weights and distinct ID colors", () => {
  assert.deepEqual(previewCriterionWeights([0.6, 0.4], 0, 0.8), [0.8, 0.19999999999999996]);
  assert.equal(previewCriterionWeights([1, 0], 0, 0.5), null);
  const entry = { hash: "base", weights: [0.6, 0.4], scores: [0.8, 0.2], ranks: [1, 2], ranking: [0, 1], discriminates: true };
  const data = { version: 1, canRun: true, showLab: false, baseHash: "base", entries: [entry],
    base: { version: 1, stageResultId: "s", executionAttemptId: "e", modelId: "m", snapshotHash: "h" },
    criterionIds: ["x", "y"], alternativeIds: ["a", "b"] };
  const contract = readSensitivityContract(data, { criteria: [], alternatives: [] });
  assert.equal(contract.sampled.length, 0);
  assert.equal(validSensitivityEntry({ ...entry, scores: [NaN, 0] }, contract.count), false);
  const lines = buildSensitivitySeries(contract, [entry], 0);
  assert.notEqual(lines[0].borderColor, lines[1].borderColor);
  assert.equal(lines[0].pointRadius, 0);
  assert.equal(lines[0].tension, 0);
  assert.deepEqual(lines[0].data, [{ x: 0.6, y: 0.8 }]);
});

test("weight grid is bounded and does not create Cartesian products", () => {
  const base = { criterionIds: ["x", "y", "z"], baseWeights: [0.4, 0.35, 0.25],
    vector: { hash: "base", weights: [0.4, 0.35, 0.25] } };
  const grid = buildWeightGrid(base);
  assert.ok(grid.vectors.length <= Math.min(LAB_LIMITS.gridVariants, 34));
  assert.equal(new Set(grid.vectors.map((v) => v.hash)).size, grid.vectors.length);
  assert.ok(grid.vectors.every((v) => Math.abs(v.weights.reduce((a, b) => a + b, 0) - 1) <= 1e-12));
  assert.throws(() => resolveLabVector(base, { weights: [{ criterionId: "x", weight: 1 }] }));
  assert.throws(() => resolveLabVector(base, { criterionId: "missing", weight: 0.2 }));
  assert.throws(() => assertBaseToken({ snapshotHash: "a" }, { snapshotHash: "b" }));
});

test("full vectors preserve precision and reject rounded-but-invalid sums", () => {
  assert.deepEqual(parseLabWeights([".123456789", ".876543211"]), [0.123456789, 0.876543211]);
  assert.equal(parseLabWeights([".6", ".40000001"]), null);
  assert.equal(parseLabWeights(["", "1"]), null);
});

import { collectCriterionSamples } from "../../Backend/modules/issues/experimentalLab/criterionSensitivity.js";

function sampleOperations() {
  const base = { criterionIds: ["x", "y"], alternativeIds: ["a", "b"], baseWeights: [.6, .4],
    vector: { hash: "base", weights: [.6, .4] } };
  const makeEntry = (v) => ({ ...v, scores: [.7, .3], ranking: [0, 1], ranks: [1, 2], discriminates: true });
  const calls = { read: 0, initialize: 0, claim: [], transient: [], compute: 0 };
  const stored = [];
  const operations = {
    baseEntry: () => makeEntry(base.vector),
    readLab: async () => { calls.read++; return { entries: stored }; },
    initializeLab: async () => { calls.initialize++; return { entries: stored }; },
    claimVariants: async (_base, vectors) => { calls.claim.push(vectors); return { hits: [], claimed: vectors }; },
    computeClaim: async (_base, claim) => { calls.compute++; return claim.claimed.map(makeEntry); },
    runTransientBatch: async (_base, vectors) => { calls.transient.push(vectors); return vectors.map(makeEntry); },
    verifyStoredEntry: (entry, vector) => { assert.deepEqual(entry.weights, vector.weights); },
  };
  return { base, operations, calls, stored, makeEntry };
}

test("Lab off batches one criterion without reading or writing Lab documents", async () => {
  const { base, operations, calls } = sampleOperations();
  const result = await collectCriterionSamples({ base, criterionId: "x", enabled: false }, operations);
  assert.equal(result.samples.length, 11);
  assert.ok(result.samples.every((s) => s.status === "ready"));
  assert.equal(calls.read, 0);
  assert.equal(calls.initialize, 0);
  assert.equal(calls.claim.length, 0);
  assert.equal(calls.transient.length, 1);
  assert.ok(calls.transient[0].length <= 11);
  assert.equal(calls.compute, 0);
});

test("Lab on reuses valid samples, claims only missing vectors and reports failure", async () => {
  const { base, operations, calls, stored, makeEntry } = sampleOperations();
  const vector = resolveLabVector(base, { criterionId: "x", weight: .8 });
  stored.push(makeEntry(vector));
  const result = await collectCriterionSamples({ base, criterionId: "x", enabled: true }, operations);
  assert.equal(result.samples.find((s) => s.weight === .8).status, "ready");
  assert.equal(calls.initialize, 0);
  assert.equal(calls.transient.length, 0);
  assert.ok(calls.claim[0].every((v) => v.hash !== vector.hash));
  assert.equal(calls.compute, 1);
  operations.computeClaim = async () => { throw new Error("failed"); };
  const failed = await collectCriterionSamples({ base, criterionId: "x", enabled: true }, operations);
  assert.equal(failed.samples.find((s) => s.weight === .8).status, "ready");
  assert.equal(failed.samples.find((s) => s.weight === .7).status, "unavailable");
});

test("zero remainder and unknown criteria do not fabricate samples", async () => {
  const { base, operations } = sampleOperations();
  base.baseWeights = [1, 0]; base.vector = { hash: "base", weights: [1, 0] };
  const result = await collectCriterionSamples({ base, criterionId: "x", enabled: false }, operations);
  assert.equal(result.samples.filter((s) => s.status === "invalid").length, 10);
  await assert.rejects(collectCriterionSamples({ base, criterionId: "other", enabled: false }, operations));
});
