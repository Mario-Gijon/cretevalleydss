import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useLabSliderPreview } from "../../../../../src/features/finishedIssueDialog/sections/experimentalLab/useLabSliderPreview.js";
import { readTopsisCurve, trustedTopsisDecoration } from "../../../../../src/features/finishedIssueDialog/sections/experimentalLab/topsisSliderPreview.js";
import { buildVikorSliderPreview } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/vikorSliderPreview.js";
import { readVikorSensitivity } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/vikorSensitivity.js";
import native from "./fixtures/vikorSliderNative.json";

const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
const tick = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const flush = () => act(async () => { await Promise.resolve(); });
afterEach(() => vi.useRealTimers());

describe("shared slider orchestration", () => {
  it("holds all confirmations and saves throughout a long pointer drag, then confirms once", async () => {
    vi.useFakeTimers();
    const confirm = vi.fn(async (value) => ({ status: "ready", value: { value, signed: true } }));
    const loadCurve = vi.fn(async () => new Map([[.5, { value: .5 }]]));
    const { result, rerender } = renderHook(({ value }) => useLabSliderPreview({
      scope: "snapshot-a", inputKey: String(value), input: value, curveKey: "cost",
      loadCurve, readCurve: (grid, n) => grid.get(n), confirm,
    }), { initialProps: { value: 0 } });
    await flush();
    act(() => result.current.sliderProps.onPointerDownCapture({ pointerId: 7, button: 0 }));
    for (let i = 1; i <= 10; i++) {
      rerender({ value: i / 10 });
      await tick(500);
      expect(result.current.confirmed).toBeNull();
    }
    expect(loadCurve).toHaveBeenCalledOnce();
    expect(confirm).not.toHaveBeenCalled();
    act(() => window.dispatchEvent(new Event("pointerup")));
    await tick(1);
    expect(confirm).toHaveBeenCalledOnce();
    expect(confirm.mock.calls[0][0]).toBe(1);
    expect(result.current.confirmed).toEqual({ value: 1, signed: true });
  });

  it.each(["pointercancel", "blur"])("recovers from %s without stranding the slider", async (event) => {
    vi.useFakeTimers();
    const confirm = vi.fn(async (value) => ({ status: "ready", value }));
    const { result, rerender } = renderHook(({ n }) => useLabSliderPreview({
      scope: "a", inputKey: String(n), input: n, confirm,
    }), { initialProps: { n: .2 } });
    act(() => result.current.sliderProps.onPointerDownCapture({ pointerId: 1, button: 0 }));
    rerender({ n: .7 }); await tick(1000);
    expect(confirm).not.toHaveBeenCalled();
    act(() => window.dispatchEvent(new Event(event)));
    await tick(1);
    expect(result.current.interacting).toBe(false);
    expect(confirm).toHaveBeenCalledOnce();
    expect(result.current.confirmed).toBe(.7);
  });

  it("does not end a new drag when the previously focused slider blurs", async () => {
    vi.useFakeTimers();
    const confirm = vi.fn(async () => ({ status: "ready", value: "signed" }));
    const first = {}, second = {};
    const { result, rerender } = renderHook(({ n }) => useLabSliderPreview({
      scope: "a", inputKey: String(n), input: n, confirm,
    }), { initialProps: { n: .2 } });
    act(() => result.current.sliderProps.onPointerDownCapture({ pointerId: 1, button: 0, currentTarget: second }));
    act(() => result.current.sliderProps.onBlur({ currentTarget: first }));
    rerender({ n: .7 }); await tick(1000);
    expect(result.current.interacting).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    act(() => result.current.sliderProps.onBlur({ currentTarget: second }));
    await tick(1);
    expect(confirm).toHaveBeenCalledOnce();
  });

  it("debounces typed and keyboard changes and ignores out-of-order confirmations", async () => {
    vi.useFakeTimers();
    const old = deferred(), confirm = vi.fn().mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce({ status: "ready", value: { signed: "new" } });
    const { result, rerender } = renderHook(({ n }) => useLabSliderPreview({
      scope: "a", inputKey: String(n), input: n, confirm,
    }), { initialProps: { n: .1 } });
    await tick(250);
    rerender({ n: .2 }); await tick(100);
    rerender({ n: .3 }); await tick(250);
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(confirm.mock.calls[0][1].aborted).toBe(true);
    await act(async () => old.resolve({ status: "ready", value: { signed: "old" } }));
    expect(result.current.confirmed).toEqual({ signed: "new" });
  });

  it("rejects old curve and preview responses across snapshot changes", async () => {
    vi.useFakeTimers();
    const oldCurve = deferred(), oldPreview = deferred();
    const loadCurve = vi.fn().mockReturnValueOnce(oldCurve.promise).mockResolvedValueOnce(new Map([[.5, "new curve"]]));
    const confirm = vi.fn().mockReturnValueOnce(oldPreview.promise).mockResolvedValueOnce({ status: "ready", value: "new signed" });
    const { result, rerender } = renderHook(({ scope }) => useLabSliderPreview({
      scope, inputKey: ".5", input: .5, curveKey: "cost", loadCurve,
      readCurve: (grid, n) => grid.get(n), confirm,
    }), { initialProps: { scope: "old" } });
    await flush(); await tick(250);
    rerender({ scope: "new" }); await flush(); await tick(250);
    await act(async () => {
      oldCurve.resolve(new Map([[.5, "old curve"]]));
      oldPreview.resolve({ status: "ready", value: "old signed" });
    });
    expect(result.current.confirmed).toBe("new signed");
    expect(result.current.display).toBe("new signed");
    expect(loadCurve.mock.calls[0][1].aborted).toBe(true);
  });

  it("blocks cached saves and previews after a stale response until retry", async () => {
    vi.useFakeTimers();
    const confirm = vi.fn().mockResolvedValueOnce({ status: "ready", value: "signed-a" })
      .mockResolvedValueOnce({ status: "stale", message: "Changed" })
      .mockResolvedValueOnce({ status: "ready", value: "signed-b" });
    const { result, rerender } = renderHook(({ n }) => useLabSliderPreview({
      scope: "a", inputKey: String(n), input: n, confirm,
    }), { initialProps: { n: .1 } });
    await tick(250); expect(result.current.confirmed).toBe("signed-a");
    rerender({ n: .2 }); await tick(250); expect(result.current.status).toBe("stale");
    rerender({ n: .1 }); expect(result.current.confirmed).toBeNull();
    act(() => result.current.retry()); await tick(250);
    expect(result.current.confirmed).toBe("signed-b");
  });

  it("reuses criterion curves and confirmed settings without interpolating off-grid inputs", async () => {
    vi.useFakeTimers();
    const loadCurve = vi.fn(async (key) => new Map([[.5, key]]));
    const confirm = vi.fn(async (n) => ({ status: "ready", value: `signed-${n}` }));
    const { result, rerender } = renderHook(({ key, n }) => useLabSliderPreview({
      scope: "a", inputKey: `${key}:${n}`, input: n, curveKey: key, loadCurve,
      readCurve: (grid, x) => grid.get(x), confirm,
    }), { initialProps: { key: "x", n: .5 } });
    await flush(); expect(result.current.display).toBe("x"); expect(result.current.confirmed).toBeNull();
    rerender({ key: "y", n: .501 }); await flush();
    expect(result.current.display).toBeNull();
    rerender({ key: "x", n: .5 }); await flush();
    expect(result.current.display).toBe("x"); expect(loadCurve).toHaveBeenCalledTimes(2);
    await tick(250); expect(result.current.confirmed).toBe("signed-0.5");
  });
});

function nativeExecution(fixture) {
  const o = fixture.official, ids = o.evidence.alternativeIds;
  return { modelApiKey: "vikor", sourcePhase: 1, rawOutput: { vikorRanking: o.evidence },
    stageAnalyses: { alternativeEvaluation: { apiModelKey: "vikor", analysis: { facts: {
      available: true, sourcePhase: 1, attemptId: "attempt", v: o.v, compromise: { status: "verified" },
      items: ids.map((id, i) => ({ id, name: id, s: o.s[i], r: o.r[i], q: o.q[i] })),
    } } } } };
}

describe("VIKOR native differential", () => {
  it.each(native.map((f) => [f.name, f]))("matches native ranks and scores or defers for %s", (_name, fixture) => {
    const execution = nativeExecution(fixture);
    const contract = readVikorSensitivity(execution);
    expect(contract).not.toBeNull();
    const preview = buildVikorSliderPreview(contract, execution);
    let certified = 0;
    for (const sample of [fixture.official, ...fixture.samples]) {
      const result = preview(sample.v);
      if (!result) continue;
      certified++;
      expect(result.ranking.map((r) => r.id)).toEqual(sample.order.map((i) => sample.evidence.alternativeIds[i]));
      for (const row of result.ranking) {
        const i = sample.evidence.alternativeIds.indexOf(row.id);
        expect(row.rank).toBe(sample.ranks[i]);
        expect(row.score).toBeCloseTo(1 - sample.q[i], 10);
      }
    }
    if (fixture.name === "mixed" || fixture.name === "crossing") expect(certified).toBeGreaterThan(3);
    if (fixture.name === "near") expect(preview(.5)).toBeNull();
    if (fixture.name === "ties") expect(preview(.5)).toBeNull();
    expect(preview(-1)).toBeNull();
  });
});

it("accepts only a complete version-matched TOPSIS curve and never infers display ties", () => {
  const base = { version: 1, stageResultId: "s", executionAttemptId: "a", modelId: "m", snapshotHash: "h" };
  const contract = { token: base, criterionIds: ["x", "y"], base: { weights: [.5, .5] }, count: { criteria: 2, alternatives: 2 } };
  const entries = Array.from({ length: 101 }, (_, i) => ({ hash: String(i), weights: [i / 100, 1 - i / 100],
    scores: [.9, .1], ranking: [0, 1], ranks: [1, 2], discriminates: true }));
  const data = { version: 1, base, criterionId: "x", entries,
    samples: entries.map((e, i) => ({ weight: i / 100, hash: e.hash })) };
  expect(readTopsisCurve(data, contract, 0).size).toBe(101);
  expect(readTopsisCurve({ ...data, base: { ...base, snapshotHash: "old" } }, contract, 0)).toBeNull();
  expect(readTopsisCurve({ ...data, samples: data.samples.slice(1) }, contract, 0)).toBeNull();
  expect(trustedTopsisDecoration([{ id: "a", position: 1, score: .5 }, { id: "b", position: 2, score: .5 }])).toBeNull();
  expect(trustedTopsisDecoration([{ id: "a", position: 1, score: .5 }, { id: "b", position: 1, score: .5 }]))
    .toEqual({ allTied: true, leaderIds: [], lastIds: [] });
});

it("checks canonical official weights in a legacy TOPSIS curve", () => {
  const base = { version: 1, stageResultId: "s", executionAttemptId: "a", modelId: "m", snapshotHash: "h" };
  const contract = { token: base, criterionIds: ["x", "y"], base: { weights: [.3, .6] }, count: { criteria: 2, alternatives: 2 } };
  const entries = Array.from({ length: 101 }, (_, i) => ({ hash: String(i),
    weights: i === 30 ? [1 / 3, 1 - 1 / 3] : [i / 100, 1 - i / 100],
    scores: [.9, .1], ranking: [0, 1], ranks: [1, 2], discriminates: true }));
  const data = { version: 1, base, criterionId: "x", entries,
    samples: entries.map((e, i) => ({ weight: i / 100, hash: e.hash })) };
  expect(readTopsisCurve(data, contract, 0).size).toBe(101);
});
