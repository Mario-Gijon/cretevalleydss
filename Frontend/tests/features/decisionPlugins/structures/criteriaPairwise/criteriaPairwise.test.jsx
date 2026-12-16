import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { criteriaPairwiseAHPStructure } from "../../../../../src/features/decisionPlugins/evaluations/structures/criteriaPairwiseAHP/index.js";
import { buildInitialEvaluation, buildPairs, getComparison, updateComparison, isCollectiveEvaluationUsable } from "../../../../../src/features/decisionPlugins/evaluations/structures/criteriaPairwise/operations/criteriaPairwise";
import CriteriaPairwiseView from "../../../../../src/features/decisionPlugins/evaluations/structures/criteriaPairwise/CriteriaPairwiseView";
import AHPView from "../../../../../src/features/decisionPlugins/evaluations/structures/criteriaPairwiseAHP/AHPView";
import { renderWithProviders } from "../../../../setup/renderWithProviders";

const decisionContext = { leafCriteria: [
  { id: "q", name: "Quality" }, { id: "c", name: "Cost", gisSource: { provider: "cretevalley-gis" } },
  { id: "d", name: "Delivery" },
] };

describe("pairwise criteria creator and expert views", () => {
  it("declares the creator contract and initializes unique criteria before issue creation", () => {
    const structure = criteriaPairwiseAHPStructure;
    expect(structure.stage).toBe("criteriaWeighting");
    expect(structure.View).toBeTypeOf("function");
    expect(structure.buildInitialEvaluation({ decisionContext })).toEqual({ comparisons: [] });
    expect(buildPairs(decisionContext.leafCriteria)).toHaveLength(3);
    expect(() => buildInitialEvaluation({ decisionContext: { leafCriteria: [
      { id: "q", name: "One" }, { id: "q", name: "Two" },
    ] } })).toThrow();
  });
  it("stores one orientation and presents its reciprocal", () => {
    const evaluation = updateComparison({ comparisons: [] }, "q", "c", 3);
    expect(getComparison(evaluation.comparisons, "c", "q")).toBeCloseTo(1 / 3);
    expect(updateComparison(evaluation, "c", "q", 2)).toEqual({
      comparisons: [{ criterionId: "c", comparedCriterionId: "q", value: 2 }],
    });
    const setEvaluation = vi.fn();
    renderWithProviders(<CriteriaPairwiseView decisionContext={decisionContext} evaluation={evaluation}
      setEvaluation={setEvaluation} readOnly={false} />);
    expect(screen.getByRole("grid")).toBeInTheDocument();
    expect(screen.getAllByRole("spinbutton")).toHaveLength(6);
    expect(screen.getAllByText("1 — Neutral")).toHaveLength(3);
    expect(screen.getByRole("spinbutton", { name: "Cost compared with Quality" })).toHaveValue(0.3333333333333333);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Quality compared with Delivery" }), { target: { value: "6" } });
    expect(setEvaluation).toHaveBeenCalledWith({ comparisons: [
      { criterionId: "q", comparedCriterionId: "c", value: 3 },
      { criterionId: "q", comparedCriterionId: "d", value: 6 },
    ] });
  });
  it("edits and clears either half of the Saaty matrix with one stored comparison", () => {
    const setEvaluation = vi.fn();
    const evaluation = { comparisons: [{ criterionId: "q", comparedCriterionId: "c", value: 3 }] };
    renderWithProviders(<AHPView decisionContext={decisionContext} evaluation={evaluation} setEvaluation={setEvaluation} />);
    const reverse = screen.getByRole("combobox", { name: "Cost compared with Quality" });
    expect(reverse).toHaveTextContent("1/3");
    fireEvent.mouseDown(reverse);
    fireEvent.click(screen.getByRole("option", { name: "2" }));
    expect(setEvaluation).toHaveBeenLastCalledWith({ comparisons: [
      { criterionId: "c", comparedCriterionId: "q", value: 2 },
    ] });
    fireEvent.mouseDown(reverse);
    fireEvent.click(screen.getByRole("option", { name: "Clear comparison" }));
    expect(setEvaluation).toHaveBeenLastCalledWith({ comparisons: [] });
  });
  it("enforces the AHP limit before rendering the grid", () => {
    const leafCriteria = Array.from({ length: 16 }, (_, index) => ({ id: `c${index}`, name: `Criterion ${index}` }));
    renderWithProviders(<AHPView decisionContext={{ leafCriteria }} evaluation={{ comparisons: [] }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("up to 15 criteria");
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
  });
  it("shows validated collective weights and consistency in read-only mode", () => {
    const collectiveEvaluation = { weightsByCriterion: { q: 0.6, c: 0.3, d: 0.1 },
      expertDiagnosticsByExpert: { expert: { consistencyRatio: 0.02, consistencyStatus: "consistent" } } };
    expect(isCollectiveEvaluationUsable({ decisionContext, collectiveEvaluation })).toBe(true);
    expect(isCollectiveEvaluationUsable({ decisionContext, collectiveEvaluation: { weightsByCriterion: { q: 1 } } })).toBe(false);
    renderWithProviders(<AHPView decisionContext={decisionContext} evaluation={{ comparisons: [] }}
      setEvaluation={vi.fn()} collectiveEvaluation={collectiveEvaluation} readOnly />);
    expect(screen.getByText(/Quality · 60.00%/)).toBeInTheDocument();
    expect(screen.getByText(/0.0200/)).toBeInTheDocument();
    expect(screen.getAllByRole("combobox").every((input) => input.getAttribute("aria-disabled") === "true")).toBe(true);
  });
  it("shows a review warning for inconsistent AHP judgments", () => {
    renderWithProviders(<AHPView decisionContext={decisionContext} evaluation={{ comparisons: [] }} readOnly
      collectiveEvaluation={{ weightsByCriterion: { q: 0.6, c: 0.3, d: 0.1 },
        expertDiagnosticsByExpert: { expert: { consistencyRatio: 0.12, consistencyStatus: "review" } } }} />);
    expect(screen.getByText(/0.1200/)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Review the comparisons");
  });
});
