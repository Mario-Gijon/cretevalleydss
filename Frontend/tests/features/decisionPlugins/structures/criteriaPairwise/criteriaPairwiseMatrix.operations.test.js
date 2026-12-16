import { describe, expect, it } from "vitest";
import { buildPairwiseMatrixColumns } from "../../../../../src/features/decisionPlugins/evaluations/shared/operations/buildPairwiseMatrixColumns.js";
import { buildPairwiseMatrixRows } from "../../../../../src/features/decisionPlugins/evaluations/shared/operations/buildPairwiseMatrixRows.js";
import { buildPairs, getComparison, updateComparison } from "../../../../../src/features/decisionPlugins/evaluations/structures/criteriaPairwise/operations/criteriaPairwise.js";
import { validateCreatorEvaluation } from "../../../../../src/features/decisionPlugins/evaluations/structures/criteriaPairwise/operations/validateCreatorEvaluation.js";
import { isSaatyComparison } from "../../../../../src/features/decisionPlugins/evaluations/structures/criteriaPairwiseAHP/saatyScale.js";

describe("criteria pairwise matrix", () => {
  it("builds the shared matrix for 15 criteria with one stored judgment per pair", () => {
    const leafCriteria = Array.from({ length: 15 }, (_, index) => ({ id: `c${index}`, name: `Criterion ${index + 1}` }));
    const rows = buildPairwiseMatrixRows({ items: leafCriteria, labelField: "criterionLabel" });
    const columns = buildPairwiseMatrixColumns({
      items: leafCriteria, labelField: "criterionLabel", labelHeader: "Criteria", renderCell: (cell) => cell,
    });
    const pairs = buildPairs(leafCriteria);
    const evaluation = { comparisons: pairs.map(({ first, second }) => ({
      criterionId: first.id, comparedCriterionId: second.id, value: 3,
    })) };

    expect(rows).toHaveLength(15);
    expect(columns).toHaveLength(16);
    expect(columns[1].renderCell({ row: rows[0] })).toMatchObject({ rowId: "c0", columnId: "c0", diagonal: true });
    expect(columns[2].renderCell({ row: rows[0] })).toMatchObject({ rowId: "c0", columnId: "c1", diagonal: false });
    expect(evaluation.comparisons).toHaveLength(105);
    expect(getComparison(evaluation.comparisons, "c14", "c0")).toBeCloseTo(1 / 3);
    expect(() => validateCreatorEvaluation({ decisionContext: { leafCriteria }, evaluation,
      isValidValue: isSaatyComparison, maximumCriteria: 15 })).not.toThrow();
  });

  it("replaces or removes the same judgment when editing the reciprocal cell", () => {
    const initial = { comparisons: [{ criterionId: "a", comparedCriterionId: "b", value: 3 }] };
    const reversed = updateComparison(initial, "b", "a", 2);
    expect(reversed.comparisons).toEqual([{ criterionId: "b", comparedCriterionId: "a", value: 2 }]);
    expect(getComparison(reversed.comparisons, "a", "b")).toBe(0.5);
    expect(updateComparison(reversed, "a", "b", null)).toEqual({ comparisons: [] });
  });
});
