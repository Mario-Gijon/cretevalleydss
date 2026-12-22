import { beforeEach, describe, expect, it, vi } from "vitest";
import { edasWeightsClient } from "../../../../../src/services/experimentalLab.service.js";

const fetcher = vi.hoisted(() => vi.fn());
vi.mock("../../../../../src/utils/authFetch", () => ({ authFetch: fetcher }));
const id = "1".repeat(24);
const base = { version: 1, stageResultId: "2".repeat(24), executionAttemptId: "3".repeat(24),
  modelId: "4".repeat(24), snapshotHash: "a".repeat(64) };

beforeEach(() => {
  fetcher.mockReset().mockResolvedValue({ ok: true, status: 200, json: async () => ({ success: true, data: {} }) });
});

describe("fixed EDAS Lab transport", () => {
  it("uses only the dedicated read, preview and save paths", async () => {
    const signal = new AbortController().signal;
    await edasWeightsClient.read(id, signal);
    await edasWeightsClient.preview(id, { ...base, extra: "discard" }, { criterionId: "x", weight: .7, score: 99 }, signal);
    const body = { targetModelId: base.modelId, scenarioName: "Private", scenarioDescription: "",
      experimentalLab: { version: 1, base, hash: "b".repeat(64), requestId: "request",
        confirmationToken: "signed", input: { weights: [{ criterionId: "x", weight: .7 }, { criterionId: "y", weight: .3 }] } } };
    await edasWeightsClient.save(id, body);
    const calls = fetcher.mock.calls;
    expect(calls.map(([url]) => url)).toEqual([
      expect.stringMatching(new RegExp(`/issues/finished/${id}/experimental-lab/edas$`)),
      expect.stringMatching(/\/edas\/preview$/), expect.stringMatching(/\/edas\/scenario$/),
    ]);
    expect(calls[0][1]).toMatchObject({ method: "GET", signal });
    expect(JSON.parse(calls[1][1].body)).toEqual({ base, input: { criterionId: "x", weight: .7 } });
    expect(JSON.parse(calls[2][1].body)).toEqual(body);
    expect(() => edasWeightsClient.read("../other")).toThrow();
  });
});
