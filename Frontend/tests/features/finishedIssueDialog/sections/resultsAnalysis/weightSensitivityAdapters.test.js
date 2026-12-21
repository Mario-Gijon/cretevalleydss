import { describe, expect, it, vi } from "vitest";
import { numericWeightAdapter, vikorWeightAdapter } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/weightSensitivityAdapters.js";
import { readNumericSensitivity } from "../../../../../src/services/numericSensitivity.service.js";
import { vikorStrategyClient } from "../../../../../src/services/experimentalLab.service.js";

vi.mock("../../../../../src/services/numericSensitivity.service.js", () => ({ readNumericSensitivity: vi.fn() }));
vi.mock("../../../../../src/services/experimentalLab.service.js", () => ({ experimentalLabClient: {}, vikorStrategyClient: { weightSensitivity: vi.fn() } }));

const facts = { attemptId: "a".repeat(24), lambda: 1, v: .5,
  criteria: [{ id: "c1", name: "Cost", weight: .4, varying: true }, { id: "c2", name: "Quality", weight: .6, varying: true }],
  items: [{ id: "a", name: "Alpha", score: 1.5, rank: 1, q: .5 }, { id: "b", name: "Beta", score: 1.25, rank: 2, q: .5 }] };
const token = { version: 1, stageResultId: "s", executionAttemptId: facts.attemptId, modelId: "m", snapshotHash: "b".repeat(64) };

describe("model weight adapters", () => {
  it("retains WASPAS values above one and its true axis", async () => {
    const samples = Array.from({ length: 101 }, (_, i) => ({ weight: i/100, status: "valid",
      scores: [1.5, 1.25], ranks: [1, 2] }));
    readNumericSensitivity.mockResolvedValue({ success: true, data: { version: 1, criterionId: "c1", base: token,
      alternativeIds: ["a", "b"], samples } });
    const adapter = numericWeightAdapter("issue", facts, "waspas");
    const result = await adapter.read(facts.criteria[0], null);
    expect(adapter.spec.max).toBe(2);
    expect(result.entries[40].scores).toEqual([1.5, 1.25]);
    expect(readNumericSensitivity).toHaveBeenCalledWith("waspas", "issue", expect.objectContaining({ executionAttemptId: facts.attemptId }), undefined);
  });
  it("accepts verified VIKOR precomputed grids with the exact official weight", async () => {
    const payload = { issue: { id: "issue", inputContractVersion: 2 },
      criteria: { nodes: ["c1","c2"].map(id => ({ id, expressionDomainId: "d", evaluationMode: "expert" })) },
      expressionDomains: [{ id: "d", typeKey: "numericContinuous" }] };
    vikorStrategyClient.weightSensitivity.mockResolvedValue({ success: true, data: { version: 1, source: "precomputed",
      criterionId: "c1", v: .5, base: token, alternativeIds: ["a","b"],
      samples: Array.from({ length: 101 }, (_, i) => ({ weight: i/100, scores: [.5,.5], ranks: [1,1] })) } });
    const adapter = vikorWeightAdapter(payload, facts);
    expect(adapter.spec.preference).toBe("lower");
    expect((await adapter.read(facts.criteria[0], null)).entries).toHaveLength(101);
  });
});
