import { expect, it } from "vitest";
import { withWaspasProfileDirections } from "../../../../../src/features/finishedIssueDialog/sections/resultsAnalysis/logic/waspasProfileDirections.js";

it("restores directions by criterion ID and leaves missing directions unavailable", () => {
  const descriptor = { key: "waspas-normalized-profile", data: { columns: [{ key: "cost" }, { key: "benefit" }, { key: "missing" }] } };
  const execution = { rawOutput: { waspasRanking: { version: 1, variant: "dss-range-1-to-2-v1", criterionIds: ["benefit", "cost"], directions: ["max", "min"] } } };
  expect(withWaspasProfileDirections(descriptor, execution).data.columns.map(c => c.direction)).toEqual(["min", "max", undefined]);
  expect(withWaspasProfileDirections(descriptor, {})).toBe(descriptor);
  expect(withWaspasProfileDirections({ ...descriptor, key: "other" }, execution).data).toBe(descriptor.data);
});
