import { hasVerifiedExecutionReport } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/legacyInterpretationAdapters.js";
import { describe, expect, it } from "vitest";
import { selectVikorKeyFindings } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/selectVikorKeyFindings.js";
import { selectDeclaredKeyFindings } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/selectDeclaredKeyFindings.js";
import { describeVikorResult, describeVikorStrategy } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/vikorPresentation.js";
import { buildModelAnalysisSections } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/modelAnalysisSections.js";

const execution = { key: "base", sourcePhase: 2, model: { technical: { apiModelKey: "vikor" } },
  rawOutput: { vikorRanking: { version: 1, alternativeIds: ["a", "b", "c"], ranks: [2, 1, 3], status: "ranked", leaderIds: ["b"], lastIds: ["c"] } } };
const stage = { apiModelKey: "vikor", analysis: { facts: { available: true, sourcePhase: 2, v: .5,
  items: [{ id: "a", name: "North design", s: .35, r: .35, q: .5 },
    { id: "b", name: "Central design", s: .46, r: .195, q: 11 / 60 },
    { id: "c", name: "South design", s: .65, r: .325, q: 57 / 62 }],
  compromise: { status: "verified", c1: false, c2: true, alternativeIds: ["b", "a"] },
} } };
const payload = (s = stage) => ({ resultsAnalysis: { executions: [{ executionKey: "base", stageAnalyses: { alternativeEvaluation: s } }] } });

describe("VIKOR findings", () => {
  it("renders declared facts as written and omits legacy or other-phase filler", () => {
    const cards = [{ kind: "shortfalls", title: "Different strengths", text: "North design has the smallest overall shortfall." }];
    const facts = { ...stage.analysis.facts, keyFindingsVersion: 1, keyFindings: cards };
    const declared = payload({ ...stage, analysis: { facts } });
    expect(selectDeclaredKeyFindings(declared, execution)).toEqual(cards);
    expect(selectDeclaredKeyFindings(declared, { ...execution, sourcePhase: 1 })).toEqual([]);
    expect(selectVikorKeyFindings(payload(), execution)).toEqual([]);
    expect(describeVikorResult(stage.analysis.facts, execution).lead).toMatch(/Central design/);
  });
  it("withholds unverified or wrong-phase evidence and preserves ties and close boundaries", () => {
    expect(selectVikorKeyFindings(payload(), { ...execution, key: "scenario" })).toEqual([]);
    expect(selectVikorKeyFindings(payload(), { ...execution, sourcePhase: 1 })).toEqual([]);
    expect(selectVikorKeyFindings(payload(), { ...execution, model: { technical: { apiModelKey: "topsis" } } })).toBeNull();
    const tied = { ...stage, analysis: { facts: { ...stage.analysis.facts,
      items: stage.analysis.facts.items.map((r) => ({ ...r, s: .5, r: .5, q: 0 })),
      compromise: { status: "unverified" } } } };
    expect(describeVikorResult(tied.analysis.facts, { ...execution, rawOutput: { vikorRanking: {
      version: 1, alternativeIds: ["a", "b", "c"], ranks: [1, 1, 1], status: "no-discrimination", leaderIds: [], lastIds: [] } } }).lead).toMatch(/does not separate/);
    expect(describeVikorStrategy(tied, { ...execution, rawOutput: {} })).toMatch(/do not separate/);
    expect(describeVikorResult(tied.analysis.facts, { ...execution, rawOutput: {} }).compromise).toMatch(/does not verify/);
  });
  it("distinguishes an endpoint change from a shared lead and uncertain endpoint", () => {
    const make = (v, items) => ({ ...stage, analysis: { facts: { ...stage.analysis.facts, v, items } } });
    const officialEnd = make(1, [
      { id: "a", name: "North", s: 0, r: 1, q: 0 },
      { id: "b", name: "Central", s: 1, r: 0, q: 1 },
      { id: "c", name: "South", s: 1, r: 1, q: 1 },
    ]);
    const endExecution = { ...execution, rawOutput: { vikorRanking: { version: 1, status: "ranked",
      alternativeIds: ["a", "b", "c"], ranks: [1, 2, 2], leaderIds: ["a"], lastIds: ["b", "c"] } } };
    expect(describeVikorStrategy(officialEnd, endExecution, true)).toMatch(/largest individual shortfall.*Central would lead instead/);
    const shared = make(.5, officialEnd.analysis.facts.items.map((r) => ({ ...r, q: r.id === "c" ? 1 : .5 })));
    const sharedExecution = { ...execution, rawOutput: { vikorRanking: { version: 1, status: "shared-lead",
      alternativeIds: ["a", "b", "c"], ranks: [1, 1, 3], leaderIds: ["a", "b"], lastIds: ["c"] } } };
    expect(describeVikorStrategy(shared, sharedExecution, true)).toMatch(/Central would lead alone/);
    const close = make(.5, [
      { id: "a", name: "A", s: 0, r: 1, q: .5 },
      { id: "b", name: "B", s: 1e-12, r: 0, q: 5e-13 },
      { id: "c", name: "C", s: 1, r: .5, q: .75 },
    ]);
    expect(describeVikorStrategy(close, { ...execution, rawOutput: {} }, true)).toBeNull();
    const tinyRange = make(0, [
      { id: "a", name: "A", s: .5, r: .7, q: 1 },
      { id: "b", name: "B", s: .5 + 1e-12, r: .2, q: 0 },
    ]);
    expect(describeVikorStrategy(tinyRange, { ...execution, rawOutput: {} }, true)).toBeNull();
  });
  it("keeps labels as text and rejects invalid evidence", () => {
    const hostile = { ...stage.analysis.facts, items: stage.analysis.facts.items.map((r, i) =>
      i === 0 ? { ...r, name: "<img src=x onerror=alert(1)>" } : r) };
    expect(describeVikorResult(hostile, execution).tradeoff).toContain("<img");
    expect(describeVikorResult({ ...hostile, items: [...hostile.items, hostile.items[0]] }, execution)).toBeNull();
    expect(describeVikorStrategy({ ...stage, analysis: { facts: { ...stage.analysis.facts, v: 2 } } }, execution)).toBeNull();
  });
});

it("keeps heterogeneous sections and missing executions separate", () => {
  const entry = (key, id, type) => ({ key, stageAnalyses: { alternativeEvaluation: { analysis: {
    sections: [{ id, title: id, order: 0, visualizations: [{ key: id, type }] }],
  } } } });
  const sections = buildModelAnalysisSections([entry("base", "topsis-closeness", "bar"),
    entry("scenario", "vikor-index", "bar"), { key: "historical", stageAnalyses: {} }]);
  expect(sections.map((s) => s.executions.map((e) => e.visualizations.length))).toEqual([[1, 0, 0], [0, 1, 0]]);
});

it("uses a full narrative only when declared and verified for this execution phase", () => {
  const entry = { analysis: { interpretation: "### General analysis\n\nA verified narrative.",
    facts: { interpretationPresentation: "verifiedMarkdownV1", interpretationScope: "execution",
      available: true, sourcePhase: 2 } } };
  expect(hasVerifiedExecutionReport(execution, entry)).toBe(true);
  expect(hasVerifiedExecutionReport({ ...execution, sourcePhase: 1 }, entry)).toBe(false);
  expect(hasVerifiedExecutionReport(execution, stage)).toBe(false);
});
