import { render, renderHook, screen, fireEvent, act } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ExperimentalLabOption } from "../../../src/features/createIssue/summary/components/ExperimentalLabOption";
import { useExperimentalLabSelection } from "../../../src/features/createIssue/hooks/useExperimentalLabSelection";

const supported = { experimentalLabCapability: { version: 1, contract: "topsisNumericWeightsV1" } };

describe("Experimental Lab summary option", () => {
  it("only shows the option for a declared capability, with a slower resolution warning", () => {
    const change = vi.fn();
    const view = render(<ExperimentalLabOption model={{ name: "TOPSIS" }} enabled={false} onChange={change} />);
    expect(screen.queryByRole("checkbox")).toBeNull();
    view.rerender(<ExperimentalLabOption model={supported} enabled={false} onChange={change} />);
    const checkbox = screen.getByRole("checkbox", { name: "Enable Experimental Lab" });
    expect(checkbox.checked).toBe(false);
    expect(screen.getByText(/resolution slower/)).toBeTruthy();
    fireEvent.click(checkbox);
    expect(change).toHaveBeenCalledWith(true);
  });

  it("resets the choice on an incompatible model and stays off when switching back", () => {
    const { result, rerender } = renderHook(({ model }) => useExperimentalLabSelection(model, false),
      { initialProps: { model: supported } });
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);
    rerender({ model: { name: "TOPSIS" } });
    expect(result.current[0]).toBe(false);
    rerender({ model: supported });
    expect(result.current[0]).toBe(false);
  });
});
