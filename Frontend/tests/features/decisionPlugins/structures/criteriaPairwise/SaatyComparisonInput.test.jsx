import { useState } from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import AHPView from "../../../../../src/features/decisionPlugins/evaluations/structures/criteriaPairwiseAHP/AHPView.jsx";
import { renderWithProviders } from "../../../../setup/renderWithProviders.jsx";

const decisionContext = { leafCriteria: [{ id: "q", name: "Quality" }, { id: "c", name: "Cost" }] };
const labels = ["1/9", "1/8", "1/7", "1/6", "1/5", "1/4", "1/3", "1/2", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
const toValue = (label) => label.startsWith("1/") ? 1 / Number(label.slice(2)) : Number(label);
const reciprocalLabel = (label) => label.startsWith("1/") ? label.slice(2) : label === "1" ? "1" : `1/${label}`;

const ControlledAHP = ({ initial = { comparisons: [] }, onUpdate, readOnly = false }) => {
  const [evaluation, setEvaluation] = useState(initial);
  return <AHPView decisionContext={decisionContext} evaluation={evaluation} readOnly={readOnly}
    setEvaluation={(next) => { onUpdate(next); setEvaluation(next); }} />;
};

describe("compact Saaty comparison", () => {
  it.each(labels)("selects %s and stores one judgment with its reciprocal", (label) => {
    const onUpdate = vi.fn();
    renderWithProviders(<ControlledAHP onUpdate={onUpdate} />);
    fireEvent.click(screen.getByRole("button", { name: "Quality compared with Cost" }));
    const dialog = screen.getByRole("dialog", { name: "Row: Quality / Column: Cost" });
    fireEvent.click(within(dialog).getByRole("button", { name: label === "1" ? "1 — Equal importance" : label, exact: true }));
    expect(onUpdate).toHaveBeenLastCalledWith({ comparisons: [{ criterionId: "q", comparedCriterionId: "c", value: toValue(label) }] });
    expect(screen.getByRole("button", { name: "Cost compared with Quality" })).toHaveTextContent(reciprocalLabel(label));
  });

  it("restores a saved comparison, highlights it, and clears both directions", async () => {
    const onUpdate = vi.fn();
    const initial = JSON.parse('{"comparisons":[{"criterionId":"c","comparedCriterionId":"q","value":4}]}');
    renderWithProviders(<ControlledAHP initial={initial} onUpdate={onUpdate} />);
    const trigger = screen.getByRole("button", { name: "Quality compared with Cost" });
    expect(trigger).toHaveTextContent("1/4");
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "1/4", pressed: true })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear comparison" }));
    expect(onUpdate).toHaveBeenLastCalledWith({ comparisons: [] });
    expect(screen.getByRole("button", { name: "Cost compared with Quality" })).toHaveTextContent(/^$/);
  });

  it("opens from the keyboard, focuses the current value and restores focus on Escape", async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn();
    renderWithProviders(<ControlledAHP initial={{ comparisons: [{ criterionId: "q", comparedCriterionId: "c", value: 3 }] }} onUpdate={onUpdate} />);
    const trigger = screen.getByRole("button", { name: "Quality compared with Cost" });
    trigger.focus();
    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "3", pressed: true })).toHaveFocus());
    await user.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("prevents editing in read-only mode", () => {
    const onUpdate = vi.fn();
    renderWithProviders(<ControlledAHP readOnly onUpdate={onUpdate}
      initial={{ comparisons: [{ criterionId: "q", comparedCriterionId: "c", value: 7 }] }} />);
    const trigger = screen.getByRole("button", { name: "Quality compared with Cost" });
    expect(trigger).toBeDisabled();
    expect(trigger).toHaveTextContent("7");
    fireEvent.click(trigger);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("selects from the reciprocal cell with the keyboard and returns focus", async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn();
    renderWithProviders(<ControlledAHP onUpdate={onUpdate} />);
    const trigger = screen.getByRole("button", { name: "Cost compared with Quality" });
    trigger.focus();
    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "1 — Equal importance" })).toHaveFocus());
    await user.tab();
    expect(within(dialog).getByRole("button", { name: "2", exact: true })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onUpdate).toHaveBeenLastCalledWith({ comparisons: [{ criterionId: "c", comparedCriterionId: "q", value: 2 }] });
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(screen.getByRole("button", { name: "Quality compared with Cost" })).toHaveTextContent("1/2");
  });
});
