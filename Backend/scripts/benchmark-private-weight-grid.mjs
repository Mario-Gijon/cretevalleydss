import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { privateGridPlan, tryPreparePrivateWeightGrid } from "../modules/issues/experimentalLab/privateWeightGrid.js";
import { gridSize } from "../modules/issues/experimentalLab/sliderGridRepository.js";
import { makeRecordedVector, makeVector } from "../modules/issues/experimentalLab/weightContract.js";

const service = fileURLToPath(new URL("../../DecisionModelsService", import.meta.url));
const python = process.env.PYTHON || "python";
const program = `
import json, sys, time
from models.private_weight_grid import ADAPTERS, calculate_batch
p = json.loads(sys.argv[1])
if p["action"] == "official":
    e = ADAPTERS[p["model"]][0](p["matrix"], p["weights"], p["directions"], p["ids"], p["cols"])
    print(json.dumps({"evidence": e[p["model"] + "Ranking"], "scores": e["collective_scores"],
                      "ranking": e["collective_ranking"]}))
else:
    start = time.perf_counter()
    results = []
    for i in range(0, len(p["variants"]), 32):
        results.extend(calculate_batch(p["model"], {"evidence": p["evidence"],
                      "variants": p["variants"][i:i+32]})["variants"])
    print(json.dumps({"results": results, "nativeMs": round((time.perf_counter()-start)*1000)}))
`;
function runPython(input) {
  const result = spawnSync(python, ["-c", program, JSON.stringify(input)], { encoding: "utf8",
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1", OPENBLAS_NUM_THREADS: "1", PYTHONPATH: process.env.PYTHONPATH || service },
    timeout: 30000, maxBuffer: 8 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(result.stderr || result.error?.message || "Native benchmark failed.");
  return JSON.parse(result.stdout);
}

const models = ["edas", "aras", "marcos"];
const selected = process.argv[2] ? models.filter(model => model === process.argv[2]) : models;
if (!selected.length) throw new Error("Choose edas, aras or marcos.");
for (const model of selected) {
  for (const [n, m] of [[3, 2], [8, 3], [16, 4]]) {
    const ids = Array.from({ length: n }, (_, i) => "a" + i);
    const cols = Array.from({ length: m }, (_, i) => "c" + i);
    const weights = ({ 2: [.613, .387], 3: [.613, .257, .13], 4: [.313, .267, .229, .191] })[m];
    const directions = cols.map((_, i) => i % 2 ? "min" : "max");
    const matrix = ids.map((_, i) => cols.map((_, j) => 1 + ((i * 13 + j * 7 + i * j * 3) % 29)));
    const official = runPython({ action: "official", model, matrix, weights, directions, ids, cols });
    const base = { criterionIds: cols, alternativeIds: ids, baseWeights: weights,
      vector: model === "edas" ? makeVector(cols, weights, true) : makeRecordedVector(cols, weights), evidence: official.evidence,
      officialAttempt: { request: { body: { context: { issue: { inputContractVersion: 1 },
        alternatives: ids.map(id => ({ id })), criteria: cols.map(id => ({ id,
          expressionDomain: { typeKey: "numericContinuous", definition: { min: 0, max: 30 } } })) },
        evaluations: [{ expert: { id: "e" }, payload: Object.fromEntries(ids.map((id, i) =>
          [id, Object.fromEntries(cols.map((c, j) => [c, matrix[i][j]]))])) }] } } },
      officialStage: { result: { rawOutput: { collective_scores: official.scores, collective_ranking: official.ranking } } } };
    const plan = privateGridPlan(model, base);
    if (!plan) throw new Error("Benchmark dimensions exceeded grid limits.");
    const start = performance.now();
    const native = runPython({ action: "batch", model, evidence: official.evidence,
      variants: plan.vectors.map(v => ({ hash: v.hash, weights: v.weights })) });
    const wallMs = Math.round(performance.now() - start);
    const entries = native.results.map((r, i) => r.status === "valid" ? { ...r, weights: plan.vectors[i].weights } : r);
    const bytes = gridSize({ scopeHash: createHash("sha256").update(model).digest("hex"),
      curves: plan.curves, entries, status: "ready", metrics: { points: plan.points, work: plan.work } });
    let offCalls = 0;
    await tryPreparePrivateWeightGrid({ issue: { apiModelKey: model, enableExperimentalLab: false },
      dependencies: { httpClient: { post: () => { offCalls++; } } } });
    console.log(JSON.stringify({ model, alternatives: n, criteria: m, points: plan.points,
      vectors: plan.vectors.length, batches: Math.ceil(plan.vectors.length / 32), cellWork: plan.work,
      nativeMs: native.nativeMs, wallMs, bsonBytes: bytes, offCalls }));
  }
}
