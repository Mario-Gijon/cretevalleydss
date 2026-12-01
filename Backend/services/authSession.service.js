import { createHash, timingSafeEqual } from "node:crypto";
import mongoose from "mongoose";
import { AuthSession } from "../models/AuthSessions.js";
import { User } from "../models/Users.js";
import { runWithTransaction } from "../utils/common/mongoose.js";
import { createUnauthorizedError } from "../utils/common/errors.js";
import {
  ACCESS_TOKEN_EXPIRES_IN_SECONDS,
  REFRESH_TOKEN_EXPIRES_IN_SECONDS,
  generateRefreshToken,
  generateToken,
} from "./token.service.js";

export const REFRESH_ROTATION_GRACE_MS = 30_000;
const REFRESH_SESSION_TTL_MS = REFRESH_TOKEN_EXPIRES_IN_SECONDS * 1000;

const hashRefreshToken = (token) =>
  createHash("sha256").update(String(token)).digest("hex");

const hashesMatch = (left, right) => {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== 64 || right.length !== 64) {
    return false;
  }
  try {
    return timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
  } catch {
    return false;
  }
};

const isValidObjectId = (value) => mongoose.Types.ObjectId.isValid(String(value ?? ""));

const issueRefreshToken = ({ userId, sessionId, generation, authVersion, issuedAt, expiresAt }) =>
  generateRefreshToken({
    uid: userId,
    sessionId,
    generation,
    authVersion,
    issuedAt,
    expiresAt,
  });

const createAccessToken = ({ userId, role, sessionId, authVersion }) =>
  generateToken(userId, role, { sessionId, authVersion });

export const createAuthenticatedSession = async ({ userId, role, authVersion = 0 }) => {
  const sessionId = new mongoose.Types.ObjectId();
  const now = new Date();
  const refreshExpiresAt = new Date(now.getTime() + REFRESH_SESSION_TTL_MS);
  const issuedAt = Math.floor(now.getTime() / 1000);
  const normalizedUserId = String(userId);
  const normalizedAuthVersion = Number(authVersion ?? 0);
  const refreshToken = issueRefreshToken({
    userId: normalizedUserId,
    sessionId,
    generation: 0,
    authVersion: normalizedAuthVersion,
    issuedAt,
    expiresAt: refreshExpiresAt,
  });
  const access = createAccessToken({
    userId: normalizedUserId,
    role,
    sessionId,
    authVersion: normalizedAuthVersion,
  });
  const authVersionFilter = normalizedAuthVersion === 0
    ? { $or: [{ authVersion: 0 }, { authVersion: { $exists: false } }] }
    : { authVersion: normalizedAuthVersion };

  await runWithTransaction(async (session) => {
    const updatedUser = await User.updateOne(
      {
        _id: userId,
        isDeleted: { $ne: true },
        accountConfirm: true,
        ...authVersionFilter,
      },
      { $set: { lastLoginAt: now } },
      { session }
    );
    if (updatedUser.matchedCount !== 1) {
      throw createUnauthorizedError("Account credentials changed. Please sign in again.");
    }

    await AuthSession.create([{
      _id: sessionId,
      userId,
      status: "active",
      authVersion: normalizedAuthVersion,
      generation: 0,
      refreshIssuedAt: issuedAt,
      refreshTokenHash: hashRefreshToken(refreshToken),
      lastUsedAt: now,
      expiresAt: refreshExpiresAt,
    }], { session });
  });

  return {
    sessionId: String(sessionId),
    accessToken: access.token,
    accessExpiresIn: access.expiresIn,
    refreshToken,
    refreshExpiresAt,
    refreshExpiresIn: REFRESH_TOKEN_EXPIRES_IN_SECONDS,
  };
};

export const findActiveAuthenticatedSession = async ({
  userId,
  sessionId,
  authVersion,
}) => {
  if (!isValidObjectId(userId) || !isValidObjectId(sessionId)) return null;
  const expectedVersion = Number(authVersion);
  if (!Number.isInteger(expectedVersion) || expectedVersion < 0) return null;

  const now = new Date();
  const [user, authSession] = await Promise.all([
    User.findOne({
      _id: userId,
      isDeleted: { $ne: true },
      accountConfirm: true,
    })
      .select("role authVersion")
      .lean(),
    AuthSession.findOne({
      _id: sessionId,
      userId,
      status: "active",
      authVersion: expectedVersion,
      expiresAt: { $gt: now },
    })
      .select("_id userId authVersion expiresAt")
      .lean(),
  ]);

  if (!user || !authSession || Number(user.authVersion ?? 0) !== expectedVersion) {
    return null;
  }

  return {
    userId: String(user._id),
    sessionId: String(authSession._id),
    authVersion: expectedVersion,
    role: user.role ?? "user",
  };
};

export const findActiveGisSession = async ({ userId, sessionId, authVersion }) => {
  if (!isValidObjectId(userId) || !isValidObjectId(sessionId)) return null;
  const expectedVersion = Number(authVersion);
  if (!Number.isInteger(expectedVersion) || expectedVersion < 0) return null;
  const now = new Date();
  const [user, authSession] = await Promise.all([
    User.findOne({
      _id: userId,
      isDeleted: { $ne: true },
      accountConfirm: true,
    })
      .select("role authVersion")
      .lean(),
    AuthSession.findOne({
      _id: sessionId,
      userId,
      status: "active",
      authVersion: expectedVersion,
      expiresAt: { $gt: now },
    })
      .select("_id userId authVersion expiresAt")
      .lean(),
  ]);
  if (
    !user
    || !authSession
    || authSession.authVersion !== expectedVersion
    || Number(user.authVersion ?? 0) !== expectedVersion
  ) {
    return null;
  }
  return {
    userId: String(user._id),
    sessionId: String(authSession._id),
    authVersion: expectedVersion,
    role: user.role ?? "user",
  };
};

export const revokeAuthSession = async ({ userId, sessionId, reason = "logout" }) => {
  if (!isValidObjectId(userId) || !isValidObjectId(sessionId)) return false;
  const result = await AuthSession.updateOne(
    { _id: sessionId, userId, status: "active" },
    { $set: { status: "revoked", revokedAt: new Date(), revokeReason: reason } }
  );
  return result.modifiedCount > 0;
};

export const revokeUserAuthSessions = async ({
  userId,
  reason = "credentials_changed",
  session = null,
}) => {
  const query = AuthSession.updateMany(
    { userId, status: "active" },
    { $set: { status: "revoked", revokedAt: new Date(), revokeReason: reason } }
  );
  if (session) query.session(session);
  return query;
};

const unauthorizedRefresh = (code = "REFRESH_TOKEN_INVALID") =>
  createUnauthorizedError("Refresh token is no longer valid. Please sign in again.", { code });

const revokeReusedFamily = async (sessionId, generation) => {
  await AuthSession.updateOne(
    {
      _id: sessionId,
      status: "active",
      generation: { $gt: generation },
    },
    {
      $set: {
        status: "revoked",
        revokedAt: new Date(),
        revokeReason: "refresh_reuse",
      },
    }
  );
};

const refreshResponseFromCurrentSession = ({ authSession, user, refreshToken }) => {
  const access = createAccessToken({
    userId: user._id,
    role: user.role ?? "user",
    sessionId: authSession._id,
    authVersion: authSession.authVersion,
  });
  return {
    userId: String(user._id),
    sessionId: String(authSession._id),
    role: user.role ?? "user",
    accessToken: access.token,
    accessExpiresIn: access.expiresIn || ACCESS_TOKEN_EXPIRES_IN_SECONDS,
    refreshToken,
    refreshExpiresAt: authSession.expiresAt,
    refreshExpiresIn: Math.max(0, Math.floor((authSession.expiresAt.getTime() - Date.now()) / 1000)),
  };
};

export const rotateRefreshSession = async ({ claims, presentedToken }) => {
  const userId = String(claims?.uid ?? "");
  const sessionId = String(claims?.sid ?? "");
  const generation = Number(claims?.gen);
  const authVersion = Number(claims?.av);
  if (
    !isValidObjectId(userId)
    || !isValidObjectId(sessionId)
    || !Number.isInteger(generation)
    || generation < 0
    || !Number.isInteger(authVersion)
    || authVersion < 0
    || typeof presentedToken !== "string"
  ) {
    throw unauthorizedRefresh();
  }

  const now = new Date();
  const [user, authSession] = await Promise.all([
    User.findOne({
      _id: userId,
      isDeleted: { $ne: true },
      accountConfirm: true,
    })
      .select("role authVersion")
      .lean(),
    AuthSession.findOne({ _id: sessionId, userId })
      .select("+refreshTokenHash +previousRefreshTokenHash"),
  ]);

  if (!user || Number(user.authVersion ?? 0) !== authVersion || !authSession) {
    if (authSession?.status === "active") {
      await revokeAuthSession({ userId, sessionId, reason: "account_or_credentials_changed" });
    }
    throw unauthorizedRefresh("REFRESH_SESSION_REVOKED");
  }
  if (authSession.status !== "active" || authSession.expiresAt <= now) {
    throw unauthorizedRefresh("REFRESH_SESSION_REVOKED");
  }

  const presentedHash = hashRefreshToken(presentedToken);
  if (
    generation === authSession.generation
    && hashesMatch(presentedHash, authSession.refreshTokenHash)
  ) {
    const refreshExpiresAt = new Date(now.getTime() + REFRESH_SESSION_TTL_MS);
    const issuedAt = Math.floor(now.getTime() / 1000);
    const successor = issueRefreshToken({
      userId,
      sessionId,
      generation: generation + 1,
      authVersion,
      issuedAt,
      expiresAt: refreshExpiresAt,
    });
    const updated = await AuthSession.updateOne(
      {
        _id: sessionId,
        userId,
        status: "active",
        generation,
        refreshTokenHash: presentedHash,
        authVersion,
        expiresAt: { $gt: now },
      },
      {
        $set: {
          generation: generation + 1,
          refreshIssuedAt: issuedAt,
          previousRefreshTokenHash: presentedHash,
          refreshTokenHash: hashRefreshToken(successor),
          lastRotatedAt: now,
          lastUsedAt: now,
          expiresAt: refreshExpiresAt,
        },
      }
    );

    if (updated.modifiedCount === 1) {
      const current = {
        ...authSession.toObject(),
        _id: authSession._id,
        authVersion,
        generation: generation + 1,
        refreshIssuedAt: issuedAt,
        expiresAt: refreshExpiresAt,
      };
      return refreshResponseFromCurrentSession({ authSession: current, user, refreshToken: successor });
    }
  }

  const current = await AuthSession.findOne({ _id: sessionId, userId })
    .select("+refreshTokenHash +previousRefreshTokenHash");
  if (!current || current.status !== "active" || current.expiresAt <= new Date()) {
    throw unauthorizedRefresh("REFRESH_SESSION_REVOKED");
  }

  const isConcurrentPreviousRefresh =
    generation === current.generation - 1
    && hashesMatch(current.previousRefreshTokenHash, presentedHash)
    && current.lastRotatedAt
    && Date.now() - current.lastRotatedAt.getTime() <= REFRESH_ROTATION_GRACE_MS;

  if (isConcurrentPreviousRefresh) {
    const currentRefreshToken = issueRefreshToken({
      userId,
      sessionId,
      generation: current.generation,
      authVersion,
      issuedAt: current.refreshIssuedAt,
      expiresAt: current.expiresAt,
    });
    await AuthSession.updateOne(
      { _id: sessionId, status: "active", generation: current.generation },
      { $set: { lastUsedAt: new Date() } }
    );
    return refreshResponseFromCurrentSession({
      authSession: current,
      user,
      refreshToken: currentRefreshToken,
    });
  }

  if (generation < current.generation) {
    await revokeReusedFamily(sessionId, generation);
    throw unauthorizedRefresh("REFRESH_TOKEN_REUSED");
  }

  throw unauthorizedRefresh();
};
