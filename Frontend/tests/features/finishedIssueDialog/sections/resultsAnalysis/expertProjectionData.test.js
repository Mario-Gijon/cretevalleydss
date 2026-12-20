import { describe, expect, it } from "vitest";
import { buildResultsVisualizationsData } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/buildResultsVisualizationsData.js";
import { buildProjectedExpertDistances } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/buildProjectedExpertDistances.js";
import { buildExpertCollectiveConnectors } from "../../../../../src/features/finishedIssueDialog/graphs/logic/buildExpertCollectiveConnectors.js";

describe("stored expert projections", () => {
  it("places relative expert points in the collective frame", () => {
    const execution = { key: "base", sourcePhase: 0, standardizedOutput: { plotsGraphic: {
      expert_points: [[1, 0], [0, 2]], expert_labels: ["First", "Second"], collective_point: [2, 3],
    } } };
    const data = buildResultsVisualizationsData({ payload: {}, executions: [execution] });
    expect(data.singleScatter.data[0].expertPoints.map(({ x, y }) => [x, y])).toEqual([[3, 3], [2, 5]]);
    expect(buildProjectedExpertDistances(data.canonicalProjections[0]).map(({ distance, closest }) => [distance, closest]))
      .toEqual([[1, true], [2, false]]);
  });

  it("keeps all true ties without treating rounded distances as equal", () => {
    const points = [{ identity: "a", x: 1, y: 0 }, { identity: "b", x: -1, y: 0 }, { identity: "c", x: 1.0001, y: 0 }];
    const collectivePoint = { x: 0, y: 0 };
    expect(buildExpertCollectiveConnectors({ expertPoints: points, collectivePoint }).map((point) => point.isClosest))
      .toEqual([true, true, false]);
    expect(buildProjectedExpertDistances({ available: true, expertPoints: points, collectivePoint }).map((point) => point.closest))
      .toEqual([true, true, false]);
    expect(buildProjectedExpertDistances({ available: false, expertPoints: points, collectivePoint })).toEqual([]);
  });
});
