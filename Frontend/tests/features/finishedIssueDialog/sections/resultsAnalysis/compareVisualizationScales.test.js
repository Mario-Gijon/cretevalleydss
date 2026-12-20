import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { compareVisualizationScales, groupCorrespondingVisualizations } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/compareVisualizationScales.js";
import { useFinishedIssueResultsSelection } from "../../../../../src/features/finishedIssueDialog/hooks/useFinishedIssueResultsSelection.js";
import { alternativeColor, alternativePointColor, NEUTRAL_ALTERNATIVE_COLOR } from "../../../../../src/components/analyticalGraphs/logic/alternativeColors.js";

const base = { alternativeIds: ["a", "b"], criterionIds: ["x"], directions: ["max"], matrix: [[1], [2]] };
const executions = [0, 1, 2].map((i) => ({ key: String(i), color: ["#27d5e4", "#6fdc68", "#a960e8"][i],
  rawOutput: { numericEvidence: { base: { ...base } } } }));
const descriptor = (key, type, data = {}) => ({ key, type, data });
const entries = (visualization) => executions.map((execution) => ({ execution, visualization }));

describe("corresponding execution charts", () => {
  it("keeps alternative colors stable when ranking changes and uses neutral for missing or coincident IDs", () => {
    const a = descriptor("topsis-numeric-closeness", "bar", { categories: ["A", "B"], categoryIds: ["a", "b"] });
    const b = descriptor("topsis-numeric-closeness", "bar", { categories: ["B", "A"], categoryIds: ["b", "a"] });
    const result = compareVisualizationScales({ executions, entries: [a, b, a].map((visualization, i) => ({ execution: executions[i], visualization })) });
    expect(result.warning).toBeNull();
    const colors = result.entries.map((entry) => entry.visualization.alternativeColors);
    expect(alternativeColor("a", colors[0])).toBe(alternativeColor("a", colors[1]));
    expect(alternativeColor("b", colors[0])).not.toBe(alternativeColor("a", colors[0]));
    expect(alternativePointColor({ id: "b" }, colors[1])).toBe(alternativeColor("b", colors[0]));
    expect(alternativePointColor({ alternativeIds: ["a", "b"] }, colors[0])).toBe(NEUTRAL_ALTERNATIVE_COLOR);
    expect(alternativeColor(undefined, colors[0])).toBe(NEUTRAL_ALTERNATIVE_COLOR);
    expect(alternativePointColor({ id: "a,b" }, colors[0])).toBe(NEUTRAL_ALTERNATIVE_COLOR);
    expect(result.entries.every((e) => e.visualization.valueAxis.max === 1)).toBe(true);
    expect(a.valueAxis).toBeUndefined();
  });

  it("shares distance axes only for the same numeric space", () => {
    const d = descriptor("topsis-numeric-ideal-distances", "scatter", { series: [{ points: [{ x: .2, y: .8 }] }] });
    const result = compareVisualizationScales({ executions, entries: entries(d) });
    expect(result.entries[0].visualization.xAxis).toEqual({ min: 0, max: .8 });
    expect(result.entries[2].visualization.yAxis).toEqual({ min: 0, max: .8 });
    const different = [...executions.slice(0, 2), { ...executions[2], rawOutput: { numericEvidence: {
      base: { ...base, matrix: [[2], [3]] } } } }];
    expect(compareVisualizationScales({ executions: different, entries: entries(d) }).warning).toMatch(/independently/);
    expect(compareVisualizationScales({ executions, entries: entries(descriptor("other", "bar")) }).warning).toMatch(/unavailable/);
  });

  it("groups matching keys and preserves missing charts per execution", () => {
    const a = descriptor("a", "bar"), b = descriptor("b", "scatter");
    const groups = groupCorrespondingVisualizations([
      { execution: executions[0], visualizations: [a, b] },
      { execution: executions[1], visualizations: [b, a] },
      { execution: executions[2], visualizations: [a] },
    ]);
    expect(groups.map((g) => g.key)).toEqual(["a", "b"]);
    expect(groups[1].entries.map((e) => e.visualization)).toEqual([b, b, null]);
  });

  it("keeps distinct scopes for charts sharing a key", () => {
    const a = { ...descriptor("profile", "bar"), scope: { dimension: "criterion", id: "a" } };
    const b = { ...descriptor("profile", "bar"), scope: { dimension: "criterion", id: "b" } };
    const groups = groupCorrespondingVisualizations([
      { execution: executions[0], visualizations: [a, b] },
      { execution: executions[1], visualizations: [b, a] },
    ]);
    expect(groups.map((group) => group.entries.map((entry) => entry.visualization))).toEqual([[a, a], [b, b]]);
  });

  it("selects one, two or three from four or more and can return to base", () => {
    const options = ["base", "a", "b", "c", "d"].map((key) => ({ key, selectable: true }));
    const { result } = renderHook(() => useFinishedIssueResultsSelection({ issueId: "issue", executionOptions: options }));
    expect(result.current.selectedExecutionKeys).toEqual(["base"]);
    act(() => result.current.addExecution("a"));
    expect(result.current.selectedExecutionKeys).toEqual(["base", "a"]);
    act(() => result.current.addExecution("b"));
    act(() => result.current.addExecution("c"));
    expect(result.current.selectedExecutionKeys).toEqual(["base", "a", "b"]);
    act(() => result.current.setSelection(["c", "d"]));
    act(() => result.current.setSelection(["base"]));
    expect(result.current.selectedExecutionKeys).toEqual(["base"]);
  });
});
