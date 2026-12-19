import { createHash } from "node:crypto";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../../app.js";
import { Participation } from "../../models/Participations.js";
import { AuthSession } from "../../models/AuthSessions.js";
import { Issue } from "../../models/Issues.js";
import { User } from "../../models/Users.js";
import {
  createAccountEligibilityFixtures,
  createConfirmedUser,
  createIssueFixture,
  createParticipationFixture,
} from "../setup/fixtures.js";
import { setupMongoDbTestHooks } from "../setup/database.js";

setupMongoDbTestHooks();

const ACCESS_SECRET = "auth-session-test-access-secret";
const REFRESH_SECRET = "auth-session-test-refresh-secret";
const GIS_SERVICE_TOKEN = "gis-session-test-service-token-123456";
const password = "Abc123";
const previousEnvironment = {};

beforeAll(() => {
  for (const key of ["JWT_SECRET", "JWT_REFRESH", "GIS_SERVICE_TOKEN"]) {
    previousEnvironment[key] = process.env[key];
  }
  process.env.JWT_SECRET = ACCESS_SECRET;
  process.env.JWT_REFRESH = REFRESH_SECRET;
  process.env.GIS_SERVICE_TOKEN = GIS_SERVICE_TOKEN;
});

afterAll(() => {
  for (const key of Object.keys(previousEnvironment)) {
    if (previousEnvironment[key] === undefined) delete process.env[key];
    else process.env[key] = previousEnvironment[key];
  }
});

const cookiePair = (response, name) => {
  const cookie = (response.headers["set-cookie"] || []).find((item) => item.startsWith(`${name}=`));
  return cookie?.split(";", 1)[0] ?? null;
};

const refreshValue = (response) => cookiePair(response, "refreshToken")?.slice("refreshToken=".length);

const login = async (user) =>
  request(app).post("/api/auth/login").send({ email: user.email, password }).expect(200);

const refresh = (token) =>
  request(app).get("/api/auth/refresh").set("Cookie", `refreshToken=${token}`);

const tokenDigest = (token) => createHash("sha256").update(token).digest("hex");

describe("persistent DSS–GIS authentication sessions", () => {
  it("creates one session per login and stores only the refresh token hash", async () => {
    const user = await createConfirmedUser();
    const response = await login(user);
    const access = jwt.verify(response.body.data.token, ACCESS_SECRET);
    const refreshToken = refreshValue(response);
    const claims = jwt.verify(refreshToken, REFRESH_SECRET);
    const session = await AuthSession.findById(claims.sid).select("+refreshTokenHash");

    expect(access).toMatchObject({ uid: String(user._id), sid: claims.sid, av: 0 });
    expect(session).toMatchObject({
      userId: user._id,
      status: "active",
      generation: 0,
      refreshTokenHash: tokenDigest(refreshToken),
    });
    expect(session.refreshTokenHash).not.toBe(refreshToken);
    expect(response.headers["set-cookie"].find((item) => item.startsWith("refreshToken="))).toContain("HttpOnly");
    expect(response.headers["set-cookie"].find((item) => item.startsWith("refreshToken="))).toContain("SameSite=Strict");
    expect(response.headers["set-cookie"].find((item) => item.startsWith("dssAccessToken="))).toContain("SameSite=Lax");
  });

  it("allows existing confirmed accounts without a persisted authVersion to create their first session", async () => {
    const user = await createConfirmedUser();
    await User.updateOne({ _id: user._id }, { $unset: { authVersion: 1 } });
    const response = await login(user);
    const claims = jwt.verify(refreshValue(response), REFRESH_SECRET);
    const session = await AuthSession.findById(claims.sid);

    expect(session.status).toBe("active");
    expect(session.authVersion).toBe(0);
    expect(await request(app).get("/api/auth/me")
      .set("Authorization", `Bearer ${response.body.data.token}`).then((result) => result.status)).toBe(200);
  });

  it("rotates refresh tokens atomically and coalesces simultaneous DSS and GIS renewals", async () => {
    const user = await createConfirmedUser();
    const initialLogin = await login(user);
    const initialRefresh = refreshValue(initialLogin);
    const responses = await Promise.all([refresh(initialRefresh), refresh(initialRefresh)]);
    responses.forEach((response) => expect(response.status).toBe(200));
    const successors = responses.map(refreshValue);
    expect(successors[0]).toBeTruthy();
    expect(successors[0]).toBe(successors[1]);
    expect(successors[0]).not.toBe(initialRefresh);

    const claims = jwt.verify(initialRefresh, REFRESH_SECRET);
    const session = await AuthSession.findById(claims.sid).select("+refreshTokenHash +previousRefreshTokenHash");
    expect(session.generation).toBe(1);
    expect(session.refreshTokenHash).toBe(tokenDigest(successors[0]));
    expect(session.previousRefreshTokenHash).toBe(tokenDigest(initialRefresh));
    expect(await refresh(initialRefresh).then((response) => response.status)).toBe(200);
  });

  it("revokes the complete session family when an old refresh token is reused outside the race window", async () => {
    const user = await createConfirmedUser();
    const initialLogin = await login(user);
    const oldAccessToken = initialLogin.body.data.token;
    const oldRefreshToken = refreshValue(initialLogin);
    const currentRefresh = await refresh(oldRefreshToken).expect(200).then(refreshValue);
    const claims = jwt.verify(oldRefreshToken, REFRESH_SECRET);
    await AuthSession.updateOne({ _id: claims.sid }, { $set: { lastRotatedAt: new Date(Date.now() - 31_000) } });

    await refresh(oldRefreshToken).expect(401);
    expect((await AuthSession.findById(claims.sid)).status).toBe("revoked");
    await request(app).get("/api/auth/me").set("Authorization", `Bearer ${oldAccessToken}`).expect(401);
    await refresh(currentRefresh).expect(401);
  });

  it("revokes on logout, accepts repeated logout, and invalidates a copied access token", async () => {
    const user = await createConfirmedUser();
    const signedIn = await login(user);
    const access = signedIn.body.data.token;
    const refreshToken = refreshValue(signedIn);
    const cookie = [
      cookiePair(signedIn, "dssAccessToken"),
      cookiePair(signedIn, "refreshToken"),
    ].join("; ");
    const claims = jwt.verify(refreshToken, REFRESH_SECRET);

    await request(app).post("/api/auth/logout").set("Cookie", cookie).expect(200);
    await request(app).post("/api/auth/logout").set("Cookie", cookie).expect(200);
    expect((await AuthSession.findById(claims.sid)).status).toBe("revoked");
    await request(app).get("/api/auth/me").set("Authorization", `Bearer ${access}`).expect(401);
    await refresh(refreshToken).expect(401);
  });

  it("revokes all devices after a password change and requires the new password", async () => {
    const user = await createConfirmedUser();
    const first = await login(user);
    const second = await login(user);
    const firstClaims = jwt.verify(refreshValue(first), REFRESH_SECRET);
    const secondClaims = jwt.verify(refreshValue(second), REFRESH_SECRET);

    await request(app)
      .put("/api/auth/me/password")
      .set("Authorization", `Bearer ${first.body.data.token}`)
      .send({ newPassword: "N3wPassword", repeatNewPassword: "N3wPassword" })
      .expect(200);

    expect((await AuthSession.findById(firstClaims.sid)).status).toBe("revoked");
    expect((await AuthSession.findById(secondClaims.sid)).status).toBe("revoked");
    await request(app).get("/api/auth/me").set("Authorization", `Bearer ${second.body.data.token}`).expect(401);
    await request(app).post("/api/auth/login").send({ email: user.email, password: "N3wPassword" }).expect(200);
    await request(app).post("/api/auth/login").send({ email: user.email, password }).expect(400);
  });

  it("revokes all DSS and GIS sessions on email change and keeps permissions tied to user IDs", async () => {
    const user = await createConfirmedUser({ role: "admin" });
    const first = await login(user);
    const second = await login(user);
    const owner = await createConfirmedUser();
    const issue = await createIssueFixture({ ownerId: owner._id });
    const invitation = await createParticipationFixture({
      issueId: issue._id, expertId: user._id,
    });

    const change = (currentPassword) => request(app).patch("/api/auth/me/email")
      .set("Authorization", `Bearer ${first.body.data.token}`)
      .send({ newEmail: "updated@example.com", currentPassword });

    await change(undefined).expect(400);
    await change("wrong").expect(400);
    await request(app).get("/api/auth/admin/check")
      .set("Authorization", `Bearer ${second.body.data.token}`).expect(200);

    const response = await change(password).expect(200);
    for (const name of ["refreshToken", "dssAccessToken"]) {
      expect(cookiePair(response, name)).toBe(`${name}=`);
    }

    for (const signedIn of [first, second]) {
      const refreshToken = refreshValue(signedIn);
      const { sid } = jwt.verify(refreshToken, REFRESH_SECRET);
      expect(await AuthSession.findById(sid).lean()).toMatchObject({
        status: "revoked", revokeReason: "email_changed",
      });
      await refresh(refreshToken).expect(401);
      await request(app).get("/api/auth/me")
        .set("Authorization", `Bearer ${signedIn.body.data.token}`).expect(401);
      await request(app).get("/api/auth/gis/me")
        .set("Cookie", cookiePair(signedIn, "dssAccessToken")).expect(401);
    }

    await request(app).post("/api/auth/login").send({ email: user.email, password }).expect(400);
    const updatedLogin = await login({ email: "updated@example.com" });
    expect(updatedLogin.body.data).toMatchObject({ userId: String(user._id), role: "admin" });
    await request(app).get("/api/auth/admin/check")
      .set("Authorization", `Bearer ${updatedLogin.body.data.token}`).expect(200);

    await request(app).post("/api/auth/signup")
      .send({ name: "New user", university: "Test", email: user.email, password, repeatPassword: password })
      .expect(201);
    const reusedEmailLogin = await login(user);
    expect(reusedEmailLogin.body.data.role).toBe("user");
    expect(reusedEmailLogin.body.data.userId).not.toBe(String(user._id));
    await request(app).get("/api/auth/admin/check")
      .set("Authorization", `Bearer ${reusedEmailLogin.body.data.token}`).expect(403);
    expect(await Participation.findById(invitation._id).lean())
      .toMatchObject({ expert: user._id, invitationStatus: "pending" });
    expect(await Participation.exists({ issue: issue._id, expert: reusedEmailLogin.body.data.userId }))
      .toBeNull();
  });

  it("creates active administrator-managed accounts", async () => {
    const admin = await createConfirmedUser({ role: "admin" });
    const signedIn = await login(admin);
    const email = "managed@example.com";
    await request(app).post("/api/admin/experts")
      .set("Authorization", `Bearer ${signedIn.body.data.token}`)
      .send({ name: "New user", university: "Test", email, password, accountConfirm: false })
      .expect(201);

    expect(await User.findOne({ email }).lean()).toMatchObject({ accountConfirm: true, role: "user" });
    await login({ email });
  });

  it("revokes existing sessions when an administrator edits a user's email", async () => {
    const admin = await createConfirmedUser({ role: "admin" });
    const target = await createConfirmedUser();
    const adminLogin = await login(admin);
    const targetLogin = await login(target);
    const newEmail = "admin-updated@example.com";

    await request(app).patch(`/api/admin/experts/${target._id}`)
      .set("Authorization", `Bearer ${adminLogin.body.data.token}`)
      .send({ email: newEmail }).expect(200);

    await refresh(refreshValue(targetLogin)).expect(401);
    await refresh(refreshValue(adminLogin)).expect(200);
    const updatedLogin = await login({ email: newEmail });
    expect(updatedLogin.body.data).toMatchObject({ userId: String(target._id), role: "user" });
  });

  it("lets administrators reassign ownership only to active accounts", async () => {
    const admin = await createConfirmedUser({ role: "admin" });
    const owner = await createConfirmedUser();
    const { newActive, historicalActive, historicalInactive, deleted } =
      await createAccountEligibilityFixtures();
    const issue = await createIssueFixture({ ownerId: owner._id });
    const signedIn = await login(admin);
    const reassignTo = (target) => request(app).patch(`/api/admin/issues/${issue._id}/owner`)
      .set("Authorization", `Bearer ${signedIn.body.data.token}`)
      .send({ newOwnerId: String(target._id) });

    await reassignTo(historicalInactive).expect(400).expect(({ body }) => {
      expect(body).toMatchObject({
        message: "Target user account is inactive",
        error: { field: "newOwnerId" },
      });
    });
    await reassignTo(deleted).expect(404);
    expect((await Issue.findById(issue._id)).ownerId).toEqual(owner._id);

    for (const target of [newActive, historicalActive]) {
      await reassignTo(target).expect(200).expect(({ body }) => {
        expect(body.data.owner.newOwner.id).toBe(String(target._id));
      });
      expect((await Issue.findById(issue._id)).ownerId).toEqual(target._id);
    }

    expect(await User.findById(historicalInactive._id).lean()).toMatchObject({
      accountConfirm: false, role: "user",
    });
  });

  it("supports global revocation while preserving independently revocable device sessions", async () => {
    const user = await createConfirmedUser();
    const first = await login(user);
    const second = await login(user);
    const firstClaims = jwt.verify(refreshValue(first), REFRESH_SECRET);
    const secondClaims = jwt.verify(refreshValue(second), REFRESH_SECRET);

    await request(app).post("/api/auth/logout-all")
      .set("Authorization", `Bearer ${first.body.data.token}`).expect(200);
    expect((await AuthSession.findById(firstClaims.sid)).status).toBe("revoked");
    expect((await AuthSession.findById(secondClaims.sid)).status).toBe("revoked");
    await request(app).get("/api/auth/me").set("Authorization", `Bearer ${second.body.data.token}`).expect(401);

    const newSession = await request(app).post("/api/auth/login").send({ email: user.email, password }).expect(200);
    const newClaims = jwt.verify(refreshValue(newSession), REFRESH_SECRET);
    expect((await AuthSession.findById(newClaims.sid)).status).toBe("active");
  });

  it("logs out one device without revoking the user's other sessions", async () => {
    const user = await createConfirmedUser();
    const first = await login(user);
    const second = await login(user);
    const firstClaims = jwt.verify(refreshValue(first), REFRESH_SECRET);
    const secondClaims = jwt.verify(refreshValue(second), REFRESH_SECRET);
    const firstCookies = [
      cookiePair(first, "dssAccessToken"),
      cookiePair(first, "refreshToken"),
    ].join("; ");

    await request(app).post("/api/auth/logout").set("Cookie", firstCookies).expect(200);
    expect((await AuthSession.findById(firstClaims.sid)).status).toBe("revoked");
    expect((await AuthSession.findById(secondClaims.sid)).status).toBe("active");
    await request(app).get("/api/auth/me").set("Authorization", `Bearer ${second.body.data.token}`).expect(200);
    await request(app).get("/api/auth/me").set("Authorization", `Bearer ${first.body.data.token}`).expect(401);
  });

  it("rejects refresh for unconfirmed, deleted, expired, and legacy stateless sessions", async () => {
    const user = await createConfirmedUser();
    const signedIn = await login(user);
    const refreshToken = refreshValue(signedIn);
    const claims = jwt.verify(refreshToken, REFRESH_SECRET);
    await User.updateOne({ _id: user._id }, { $set: { accountConfirm: false } });
    await refresh(refreshToken).expect(401);
    expect((await AuthSession.findById(claims.sid)).status).toBe("revoked");

    const inactiveUser = await createConfirmedUser();
    const inactiveLogin = await login(inactiveUser);
    const inactiveToken = refreshValue(inactiveLogin);
    const inactiveClaims = jwt.verify(inactiveToken, REFRESH_SECRET);
    await User.updateOne({ _id: inactiveUser._id }, { $set: { isDeleted: true } });
    await refresh(inactiveToken).expect(401);
    expect((await AuthSession.findById(inactiveClaims.sid)).status).toBe("revoked");

    const expiringUser = await createConfirmedUser();
    const expiringLogin = await login(expiringUser);
    const expiringToken = refreshValue(expiringLogin);
    const expiringClaims = jwt.verify(expiringToken, REFRESH_SECRET);
    await AuthSession.updateOne({ _id: expiringClaims.sid }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await refresh(expiringToken).expect(401);

    const legacy = jwt.sign({ uid: String(expiringUser._id) }, REFRESH_SECRET, { expiresIn: "1m" });
    await refresh(legacy).expect(401);
  });

  it("verifies the exact live session through the internal GIS service endpoint", async () => {
    const user = await createConfirmedUser();
    const signedIn = await login(user);
    const refreshToken = refreshValue(signedIn);
    const claims = jwt.verify(refreshToken, REFRESH_SECRET);
    const url = `/api/auth/gis/sessions/${claims.sid}?userId=${user._id}&authVersion=0`;
    const headers = { "X-GIS-Service-Token": GIS_SERVICE_TOKEN };

    await request(app).get(url).set(headers).expect(200).expect(({ body }) => {
      expect(body.data).toMatchObject({
        userId: String(user._id),
        sessionId: claims.sid,
        authVersion: 0,
        role: "user",
      });
    });
    await request(app).post("/api/auth/logout")
      .set("Cookie", `${cookiePair(signedIn, "dssAccessToken")}; ${cookiePair(signedIn, "refreshToken")}`)
      .expect(200);
    await request(app).get(url).set(headers).expect(404);
  });
});
