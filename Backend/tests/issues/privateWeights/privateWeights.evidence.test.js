import { describe, expect, it, vi } from "vitest";
import native from "./fixtures/native.json" with { type: "json" };
import edges from "./fixtures/edges.json" with { type: "json" };
import { isValidArasWeightEvidence } from "../../../modules/issues/modelExecution/validateArasWeightEvidence.js";
import { isValidMarcosRankingEvidence } from "../../../modules/issues/modelExecution/validateMarcosRankingEvidence.js";
import { matchesNumericRequestMatrix } from "../../../modules/issues/shared/verifyNumericRequestMatrix.js";
import { resolveExperimentalLabConfigOrThrow } from "../../../modules/issues/creation/resolveIssueCreationOptions.js";
import { tryPrepareSliderGrids } from "../../../modules/issues/experimentalLab/prepareSliderGrids.js";
import { Issue } from "../../../models/Issues.js";

describe.each(["aras", "marcos"])("%s complete weight evidence", model => {
  const valid = model === "aras" ? isValidArasWeightEvidence : isValidMarcosRankingEvidence;
  it("checks native regular, zero-weight, flat and reference-boundary evidence", () => {
    for (const result of [...Object.values(native[model]), ...Object.values(edges[model])]) expect(valid(result)).toBe(true);
    const flat = edges[model].flatUndefined.rawOutput;
    expect(flat[model + "Utilities"].scaleDefined).toBe(false);
    const zero = edges[model].zeroAnti.rawOutput;
    if (model === "marcos") {
      expect(zero.marcosUtilities.exactAntiIdealTotal).toBe("0/1");
      expect(zero.marcosUtilities.utilityModes).toEqual(["continuous-extension", "continuous-extension"]);
      expect(zero.marcosUtilities.exactKMinus).toEqual([null, null]);
    }
  });
  it("rejects altered matrix, reference, contributions, score and rank evidence", () => {
    const changes = [
      r => { r.rawOutput.collective_matrix[0][0]++; },
      r => { r.rawOutput.matrix_used[0][0]++; },
      r => { r.rawOutput.weights_used[0] = .9; },
      r => { r.rawOutput[model + "Utilities"].ideal[0] = 100; },
      r => { r.rawOutput[model + "Utilities"].weightedMatrix[0][0] = .1; },
      r => { r.rawOutput[model + "Ranking"].exactScores[0] = "1/2"; },
      r => { r.rawOutput[model + "Ranking"].leaderIds = ["foreign"]; },
      r => { r.rankedAlternatives[0].rank = 2; },
    ];
    for (const change of changes) {
      const result = structuredClone(native[model]["0.6,0.4"]);
      change(result);
      expect(valid(result)).toBe(false);
    }
  });
});

it("reconstructs exact equal-expert means, discrete grids and v2 objective cells", () => {
  const criterion = { id: "x", type: "benefit",
    expressionDomain: { typeKey: "numericDiscrete", definition: { min: 0, max: 1, step: .1 } } };
  const request = { context: { issue: {}, alternatives: [{ id: "A" }, { id: "B" }], criteria: [criterion] },
    evaluations: [.1, .2, .30000000000000004].map((a, i) => ({ expert: { id: "e" + i },
      payload: { A: { x: a }, B: { x: [.3, .3, .4][i] } } })) };
  const evidence = { alternativeIds: ["A", "B"], criterionIds: ["x"], exactMatrix: [["1/5"], ["1/3"]] };
  expect(matchesNumericRequestMatrix(request, evidence)).toBe(true);
  const mixed = structuredClone(request);
  mixed.context.issue.inputContractVersion = 2;
  Object.assign(mixed.context.criteria[0], { evaluationMode: "expert" });
  mixed.context.criteria.push({ id: "y", evaluationMode: "objective", objectiveValues: { A: -2, B: 0 } });
  expect(matchesNumericRequestMatrix(mixed, { ...evidence, criterionIds: ["x", "y"],
    exactMatrix: [["1/5", "-2/1"], ["1/3", "0/1"]] })).toBe(true);
  mixed.evaluations[0].payload.A.x = .15;
  expect(matchesNumericRequestMatrix(mixed, { ...evidence, criterionIds: ["x", "y"] })).toBe(false);
  request.evaluations[0].expert.id = "e1";
  expect(matchesNumericRequestMatrix(request, evidence)).toBe(false);
});

it.each(["aras", "marcos"])("requires an explicit %s capability and does no grid work", async model => {
  const capability = { version: 1, contract: model + "NumericWeightsV1" };
  const definition = { apiModelKey: model, modelKind: "issue", evaluationStructureKey: "alternativeCriteriaMatrix",
    usesCriteriaWeights: true, experimentalLabCapability: capability };
  expect(resolveExperimentalLabConfigOrThrow({ requested: true, model: definition })).toEqual({
    enableExperimentalLab: true, experimentalLabCapability: capability });
  expect(() => resolveExperimentalLabConfigOrThrow({ requested: true,
    model: { ...definition, apiModelKey: model === "aras" ? "marcos" : "aras" } })).toThrow();
  const read = vi.spyOn(Issue, "findById");
  try {
    for (const enabled of [false, true]) {
      await tryPrepareSliderGrids({ issue: { apiModelKey: model, enableExperimentalLab: enabled,
        experimentalLabCapability: capability } });
    }
    expect(read).not.toHaveBeenCalled();
  } finally { read.mockRestore(); }
});
