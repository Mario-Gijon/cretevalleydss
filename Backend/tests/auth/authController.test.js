import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  requestAuthenticatedEmailChange: vi.fn(),
  signupAccount: vi.fn(),
}));

vi.mock("../../modules/auth/index.js", () => auth);

import { modifyEmail, signupUser } from "../../controllers/auth.controller.js";

const response = () => ({
  status: vi.fn().mockReturnThis(),
  json: vi.fn().mockReturnThis(),
  clearCookie: vi.fn().mockReturnThis(),
});

describe("account and email controllers", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("sends a 201 signup response after persistence", async () => {
    const res = response();
    const body = { email: "new@example.com", password: "Abc123" };
    auth.signupAccount.mockImplementation(({ beforeSessionCleanup }) =>
      beforeSessionCleanup({ message: "Signup successful" })
    );

    await signupUser({ body }, res);

    expect(auth.signupAccount).toHaveBeenCalledWith({
      payload: body,
      beforeSessionCleanup: expect.any(Function),
    });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({
      success: true, message: "Signup successful", data: null,
    });
    expect(res.clearCookie).not.toHaveBeenCalled();
  });

  it("passes the current password and clears both session cookies after an email change", async () => {
    const res = response();
    const body = { newEmail: "new@example.com", currentPassword: "Abc123" };
    auth.requestAuthenticatedEmailChange.mockImplementation(({ beforeSessionCleanup }) =>
      beforeSessionCleanup({ message: "Email changed successfully" })
    );

    await modifyEmail({ uid: "user-id", body }, res);

    expect(auth.requestAuthenticatedEmailChange).toHaveBeenCalledWith({
      userId: "user-id",
      ...body,
      beforeSessionCleanup: expect.any(Function),
    });
    expect(res.clearCookie.mock.calls.map(([name]) => name)).toEqual([
      "refreshToken", "dssAccessToken",
    ]);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      success: true, message: "Email changed successfully", data: null,
    });
  });

  it.each([400, 404, 409, 500])("propagates an email change failure (%i) before touching the response", async (statusCode) => {
    const res = response();
    const error = Object.assign(new Error("Email change failed"), { statusCode });
    auth.requestAuthenticatedEmailChange.mockRejectedValue(error);

    await expect(modifyEmail({ uid: "user-id", body: {} }, res)).rejects.toBe(error);
    expect(res.clearCookie).not.toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });
});
