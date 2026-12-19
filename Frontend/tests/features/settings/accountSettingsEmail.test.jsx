import { useState } from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthContext, useAuthContext } from "../../../src/context/auth/auth.context.js";
import { AccountSettings } from "../../../src/features/settings/index.js";
import { PrivateRoute } from "../../../src/routing/AppRouteGuards.jsx";
import { clearAccessToken, getAccessToken, setAccessToken } from "../../../src/utils/authFetch.js";
import { server } from "../../mocks/server.js";
import { renderWithProviders } from "../../setup/renderWithProviders.jsx";

const EMAIL_URL = "http://localhost:4010/auth/me/email";

function SettingsRoutes() {
  const auth = useAuthContext();
  const [isLoggedIn, setIsLoggedIn] = useState(true);
  const [open, setOpen] = useState(true);

  return (
    <AuthContext.Provider value={{ ...auth, isLoggedIn, setIsLoggedIn }}>
      <Routes>
        <Route path="/dashboard" element={
          <PrivateRoute isLoggedIn={isLoggedIn} hasPendingBackendChange={false}>
            <AccountSettings open={open} setOpen={setOpen} />
          </PrivateRoute>
        } />
        <Route path="/login" element={<h1>Login</h1>} />
      </Routes>
    </AuthContext.Provider>
  );
}

function renderSettings() {
  const showSnackbarAlert = vi.fn();
  renderWithProviders(<SettingsRoutes />, {
    route: "/dashboard",
    authValue: {
      value: {
        email: "alice@example.test",
        name: "Alice Analyst",
        university: "Test University",
      },
    },
    snackbarValue: { showSnackbarAlert },
  });
  return { user: userEvent.setup(), showSnackbarAlert };
}

async function enterNewEmail(user, email) {
  const input = screen.getByRole("textbox", { name: "Email" });
  await user.clear(input);
  await user.type(input, email);
}

afterEach(clearAccessToken);

describe("changing the account email", () => {
  it("requires the current password and redirects after a successful change", async () => {
    const updateEmail = vi.fn();
    server.use(http.patch(EMAIL_URL, async ({ request }) => {
      updateEmail(await request.json(), request.headers.get("Authorization"));
      return HttpResponse.json({ success: true, message: "Email changed successfully" });
    }));
    setAccessToken("test-access-token");

    const { user, showSnackbarAlert } = renderSettings();
    expect(screen.queryByLabelText("Current password")).not.toBeInTheDocument();

    await enterNewEmail(user, "alice+new@example.test");
    const save = screen.getByRole("button", { name: "Modify Email" });
    expect(save).toBeDisabled();
    await user.keyboard("{Enter}");
    expect(updateEmail).not.toHaveBeenCalled();

    const password = screen.getByLabelText("Current password");
    expect(password).toHaveAttribute("type", "password");
    await user.type(password, "password123{Enter}");

    expect(await screen.findByRole("heading", { name: "Login" })).toBeVisible();
    expect(updateEmail).toHaveBeenCalledExactlyOnceWith(
      { newEmail: "alice+new@example.test", currentPassword: "password123" },
      "Bearer test-access-token"
    );
    expect(getAccessToken()).toBeNull();
    expect(showSnackbarAlert).toHaveBeenCalledWith(
      "Email changed successfully. Sign in with your new email.",
      "success"
    );
  });

  it.each([
    {
      email: "alice+new@example.test",
      status: 400,
      message: "Current password is incorrect",
      error: { code: "BAD_REQUEST", field: "currentPassword" },
      label: "Current password",
      feedback: "Current password is incorrect",
    },
    {
      email: "invalid-email",
      status: 400,
      message: "Validation failed.",
      error: { code: "BAD_REQUEST", field: "newEmail", details: { newEmail: "Invalid email" } },
      label: "Email",
      feedback: "Invalid email",
    },
    {
      email: "registered@example.test",
      status: 409,
      message: "Email already registered",
      error: { code: "CONFLICT", field: "newEmail" },
      label: "Email",
      feedback: "Email already registered",
    },
  ])("shows $feedback on the corresponding field", async ({ email, status, message, error, label, feedback }) => {
    server.use(http.patch(EMAIL_URL, () =>
      HttpResponse.json({ success: false, message, error }, { status })
    ));
    setAccessToken("test-access-token");

    const { user } = renderSettings();
    await enterNewEmail(user, email);
    await user.type(screen.getByLabelText("Current password"), "password123");
    await user.click(screen.getByRole("button", { name: "Modify Email" }));

    expect(await screen.findByText(feedback)).toBeVisible();
    expect(screen.getByLabelText(label, { exact: true })).toHaveAccessibleDescription(feedback);
    expect(screen.queryByRole("heading", { name: "Login" })).not.toBeInTheDocument();
    expect(getAccessToken()).toBe("test-access-token");
  });
});
