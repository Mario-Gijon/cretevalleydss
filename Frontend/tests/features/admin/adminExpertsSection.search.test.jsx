import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../../src/services/admin.service", () => ({
  getAllUsers: vi.fn(async () => ({
    success: true,
    data: {
      users: [
        { id: "1", name: "Ana Pérez", email: "ana@example.com", university: "Granada", role: "expert", accountConfirm: true },
        { id: "2", name: "Luis Martín", email: "luis@example.com", university: "Oviedo", role: "expert", accountConfirm: true },
        { id: "3", name: "Eva Ruiz", email: "eva@example.com", university: "Sevilla", role: "expert", accountConfirm: false },
      ],
    },
  })),
  createUser: vi.fn(),
  deleteUser: vi.fn(),
  updateUser: vi.fn(),
}));

import AdminExpertsSection from "../../../src/features/admin/experts/AdminExpertsSection";
import { getAllUsers } from "../../../src/services/admin.service";
import { renderWithProviders } from "../../setup/renderWithProviders";

describe("AdminExpertsSection search", () => {
  it("clears only the focused search on Escape", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminExpertsSection />);

    expect(await screen.findByText("Ana Pérez")).toBeInTheDocument();
    const search = screen.getByRole("textbox", { name: "Search experts" });
    const status = screen.getByRole("combobox");
    const count = screen.getByRole("status");

    await user.click(status);
    await user.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Active" }));
    await user.type(search, "Ana");
    expect(count).toHaveTextContent("Showing 1 of 3 experts");
    expect(screen.queryByText("Luis Martín")).not.toBeInTheDocument();

    await user.tab();
    expect(screen.getByRole("button", { name: "Clear search" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(search).toHaveValue("Ana");
    expect(count).toHaveTextContent("Showing 1 of 3 experts");

    await user.click(search);
    await user.keyboard("{Escape}");
    expect(search).toHaveValue("");
    expect(search).toHaveFocus();
    expect(status).toHaveTextContent("Active");
    expect(count).toHaveTextContent("Showing 2 of 3 experts");
    expect(screen.getByText("Ana Pérez")).toBeInTheDocument();
    expect(screen.getByText("Luis Martín")).toBeInTheDocument();
    expect(screen.queryByText("Eva Ruiz")).not.toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(search).toHaveFocus();
    expect(search).toHaveValue("");
    expect(status).toHaveTextContent("Active");
    expect(count).toHaveTextContent("Showing 2 of 3 experts");
  });

  it("reports visible and total experts as search and status change", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminExpertsSection />);

    expect(await screen.findByText("Ana Pérez")).toBeInTheDocument();
    const count = screen.getByRole("status");
    const search = screen.getByRole("textbox", { name: "Search experts" });
    const status = screen.getByRole("combobox");
    expect(count).toHaveTextContent("Showing 3 of 3 experts");

    await user.type(search, "Ana");
    expect(count).toHaveTextContent("Showing 1 of 3 experts");
    expect(search).toHaveFocus();

    await user.click(status);
    await user.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Inactive" }));
    expect(count).toHaveTextContent("Showing 0 of 3 experts");
    expect(screen.getByText("No experts match your search")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(count).toHaveTextContent("Showing 1 of 3 experts");
    await user.click(status);
    await user.click(within(screen.getByRole("listbox")).getByRole("option", { name: "All statuses" }));
    expect(count).toHaveTextContent("Showing 3 of 3 experts");
  });

  it("clears search by keyboard while preserving the status filter", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminExpertsSection />);

    expect(await screen.findByText("Ana Pérez")).toBeInTheDocument();
    const search = screen.getByRole("textbox", { name: "Search experts" });
    expect(screen.queryByRole("button", { name: "Clear search" })).not.toBeInTheDocument();

    const status = screen.getByRole("combobox");
    await user.click(status);
    await user.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Active" }));
    await user.type(search, "Ana");

    const clear = screen.getByRole("button", { name: "Clear search" });
    expect(screen.queryByText("Luis Martín")).not.toBeInTheDocument();
    expect(screen.queryByText("Eva Ruiz")).not.toBeInTheDocument();
    await user.tab();
    expect(clear).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(search).toHaveValue("");
    expect(search).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Clear search" })).not.toBeInTheDocument();
    expect(status).toHaveTextContent("Active");
    expect(screen.getByText("Ana Pérez")).toBeInTheDocument();
    expect(screen.getByText("Luis Martín")).toBeInTheDocument();
    expect(screen.queryByText("Eva Ruiz")).not.toBeInTheDocument();
  });

  it("clears an empty-result search from the message and restores the active results", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminExpertsSection />);

    expect(await screen.findByText("Ana Pérez")).toBeInTheDocument();
    const search = screen.getByRole("textbox", { name: "Search experts" });
    const status = screen.getByRole("combobox");
    const count = screen.getByRole("status");
    await user.click(status);
    await user.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Active" }));
    await user.type(search, "missing");
    expect(count).toHaveTextContent("Showing 0 of 3 experts");
    const action = within(screen.getByRole("cell", { name: /No experts match your search/ }))
      .getByRole("button", { name: "Clear search query" });
    await user.tab();
    await user.tab();
    await user.tab();
    await user.tab();
    await user.tab();
    expect(action).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(search).toHaveFocus();
    expect(search).toHaveValue("");
    expect(status).toHaveTextContent("Active");
    expect(count).toHaveTextContent("Showing 2 of 3 experts");
    expect(screen.getByText("Ana Pérez")).toBeInTheDocument();
    expect(screen.getByText("Luis Martín")).toBeInTheDocument();
    expect(screen.queryByText("Eva Ruiz")).not.toBeInTheDocument();
    expect(screen.queryByText("No experts match your search")).not.toBeInTheDocument();
  });

  it("shows a status-only empty state for an empty or whitespace search", async () => {
    vi.mocked(getAllUsers).mockResolvedValueOnce({
      success: true,
      data: { users: [{ id: "1", name: "Ana Pérez", accountConfirm: true }] },
    });
    const user = userEvent.setup();
    renderWithProviders(<AdminExpertsSection />);
    expect(await screen.findByText("Ana Pérez")).toBeInTheDocument();
    const search = screen.getByRole("textbox", { name: "Search experts" });
    await user.click(screen.getByRole("combobox"));
    await user.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Inactive" }));
    expect(screen.getByText("No experts match this status")).toBeInTheDocument();
    await user.type(search, "   ");
    const cell = screen.getByRole("cell", { name: /No experts match this status/ });
    expect(within(cell).queryByRole("button", { name: "Clear search" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Showing 0 of 1 experts");
    await user.click(screen.getByRole("combobox"));
    await user.click(within(screen.getByRole("listbox")).getByRole("option", { name: "All statuses" }));
    expect(screen.getByText("Ana Pérez")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Showing 1 of 1 experts");
  });

  it("shows the initial empty list without a clear action", async () => {
    vi.mocked(getAllUsers).mockResolvedValueOnce({ success: true, data: { users: [] } });
    renderWithProviders(<AdminExpertsSection />);
    expect(await screen.findByText("No experts found")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear search" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Showing 0 of 0 experts");
  });
});
