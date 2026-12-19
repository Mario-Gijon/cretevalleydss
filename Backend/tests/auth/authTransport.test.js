import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const authState = vi.hoisted(() => ({
  payload: {
    uid: "000000000000000000000001",
    role: "user",
  },
}));

vi.mock("jsonwebtoken", () => ({
  default: {
    sign: (payload) => `access-token:${payload?.uid ?? "unknown"}`,
    verify: () => authState.payload,
  },
}));

import app from "../../app.js";
import { createAuthenticatedSession } from "../../services/authSession.service.js";
import { User } from "../../models/Users.js";
import { createConfirmedUser } from "../setup/fixtures.js";
import { setupMongoDbTestHooks } from "../setup/database.js";

setupMongoDbTestHooks();

describe("auth transport contracts", () => {
  beforeEach(async () => {
    const user = await createConfirmedUser();
    const issued = await createAuthenticatedSession({
      userId: user._id,
      role: user.role,
      authVersion: 0,
    });
    authState.payload = {
      uid: String(user._id),
      role: user.role,
      sid: issued.sessionId,
      av: 0,
    };
  });

  it("POST /api/auth/logout clears the refresh cookie and returns the exact success envelope", async () => {
    const response = await request(app).post("/api/auth/logout").expect(200);

    expect(response.body).toEqual({
      success: true,
      message: "Logged out successfully",
      data: null,
    });
    const cookies = response.headers["set-cookie"];
    expect(cookies).toHaveLength(2);
    expect(cookies.find((cookie) => cookie.startsWith("refreshToken="))).toContain("Path=/");
    expect(cookies.find((cookie) => cookie.startsWith("refreshToken="))).toContain("SameSite=Strict");
    expect(cookies.find((cookie) => cookie.startsWith("dssAccessToken="))).toContain("HttpOnly");
    expect(cookies.find((cookie) => cookie.startsWith("dssAccessToken="))).toContain("SameSite=Lax");
  });

  it("GET /api/auth/admin/check preserves the non-admin forbidden envelope", async () => {
    const response = await request(app)
      .get("/api/auth/admin/check")
      .set("Authorization", "Bearer user-token")
      .expect(403);

    expect(response.body).toEqual({
      success: false,
      message: "Admin only.",
      data: null,
      error: {
        code: "FORBIDDEN",
        field: null,
        details: null,
      },
    });
  });

  it("GET /api/auth/admin/check preserves the admin success envelope", async () => {
    const admin = await createConfirmedUser({ role: "admin" });
    const issued = await createAuthenticatedSession({
      userId: admin._id,
      role: admin.role,
      authVersion: 0,
    });
    authState.payload = {
      uid: String(admin._id),
      role: "admin",
      sid: issued.sessionId,
      av: 0,
    };

    const response = await request(app)
      .get("/api/auth/admin/check")
      .set("Authorization", "Bearer admin-token")
      .expect(200);

    expect(response.body).toEqual({
      success: true,
      message: "Admin access granted",
      data: null,
    });
  });

  it.each([
    ["/api/auth/account/confirm", "tokenConfirm"],
    ["/api/auth/email-change/confirm", "emailTokenConfirm"],
  ])("returns 404 for retired route %s and preserves historical data", async (path, field) => {
    const user = await createConfirmedUser({
      accountConfirm: false,
      [field]: "historical-token",
    });
    const response = await request(app).get(`${path}/historical-token`).expect(404);
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(await User.findById(user._id).lean()).toMatchObject({
      email: user.email,
      accountConfirm: false,
      [field]: "historical-token",
    });
  });
});
