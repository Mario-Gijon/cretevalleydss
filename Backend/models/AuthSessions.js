import { model, Schema } from "mongoose";

const authSessionSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    status: {
      type: String,
      enum: ["active", "revoked"],
      default: "active",
      required: true,
    },
    authVersion: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    generation: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    refreshIssuedAt: {
      type: Number,
      required: true,
    },
    refreshTokenHash: {
      type: String,
      required: true,
      unique: true,
      select: false,
    },
    previousRefreshTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    lastRotatedAt: {
      type: Date,
      default: null,
    },
    lastUsedAt: {
      type: Date,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokeReason: {
      type: String,
      default: null,
      maxlength: 64,
    },
  },
  { timestamps: true }
);

authSessionSchema.index({ userId: 1, status: 1 });
authSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthSession = model("AuthSession", authSessionSchema);
