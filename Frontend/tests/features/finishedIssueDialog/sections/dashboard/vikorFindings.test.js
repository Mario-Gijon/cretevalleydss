import { describe, expect, it } from "vitest";
import { selectVikorKeyFindings } from "../../../../../src/features/finishedIssueDialog/sections/dashboard/logic/selectVikorKeyFindings.js";
import { buildModelAnalysisSections } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/modelAnalysisSections.js";

const cards = [
  { kind: "balance", title: "Group utility and individual regret", text: "A has the lowest S, while B has the lowest R." },
  { kind: "compromise", title: "Compromise unverified", text: "The provider returned a different set from the 2004 conditions." },
  { kind: "strategy", title: "Strategy coefficient", text: "At v = 0.5, Q weights normalized S at 50% and normalized R at 50%." },
];
const execution = { key: "base", sourcePhase: 2, model: { technical: { apiModelKey: "vikor" } } };
const payload = (findings = cards) => ({ resultsAnalysis: { executions: [{ executionKey: "base", stageAnalyses: {
  alternativeEvaluation: { apiModelKey: "vikor", analysis: { facts: { sourcePhase: 2, keyFindings: findings } } },
} }] } });

describe("VIKOR findings", () => {
  it("uses only three distinct findings for the selected execution and phase", () => {
    expect(selectVikorKeyFindings(payload(), execution)).toEqual(cards);
    expect(selectVikorKeyFindings(payload(), { ...execution, key: "scenario" })).not.toEqual(cards);
    expect(selectVikorKeyFindings(payload(), { ...execution, sourcePhase: 1 })).not.toEqual(cards);
    expect(selectVikorKeyFindings(payload([cards[0], cards[0], cards[2]]), execution)).toHaveLength(3);
    expect(selectVikorKeyFindings(payload([cards[0], cards[0], cards[2]]), execution)[0].title).toMatch(/unavailable/);
    expect(selectVikorKeyFindings(payload(), { ...execution, model: { technical: { apiModelKey: "topsis" } } })).toBeNull();
  });
  it("leaves text as text and never borrows another execution's evidence", () => {
    const hostile = cards.map((c, i) => i ? c : { ...c, text: "<img src=x onerror=alert(1)> [name](url)" });
    expect(selectVikorKeyFindings(payload(hostile), execution)[0].text).toBe(hostile[0].text);
    expect(selectVikorKeyFindings({}, execution).map((c) => c.kind)).toEqual(["flows", "commitment", "strategy"]);
  });
});

it("keeps heterogeneous sections and missing executions separate for one to three selections", () => {
  const entry = (key, id, type) => ({ key, stageAnalyses: { alternativeEvaluation: { analysis: {
    sections: [{ id, title: id, order: 0, visualizations: [{ key: id, type }] }],
  } } } });
  const topsis = entry("base", "topsis-closeness", "bar");
  const vikor = entry("scenario", "vikor-index", "bar");
  const missing = { key: "historical", stageAnalyses: {} };
  expect(buildModelAnalysisSections([topsis])).toHaveLength(1);
  expect(buildModelAnalysisSections([topsis, vikor])).toHaveLength(2);
  const sections = buildModelAnalysisSections([topsis, vikor, missing]);
  expect(sections.map((s) => s.executions.map((e) => e.visualizations.length))).toEqual([[1, 0, 0], [0, 1, 0]]);
});
