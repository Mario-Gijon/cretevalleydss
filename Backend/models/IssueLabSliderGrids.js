import { Schema, model } from "mongoose";

// Derived Lab data is deliberately separate from the immutable official result.
const schema = new Schema({
  issue: { type: Schema.Types.ObjectId, required: true },
  baseAttempt: { type: Schema.Types.ObjectId, required: true },
  baseStageResult: { type: Schema.Types.ObjectId, required: true },
  cacheVersion: { type: Number, required: true },
  scopeHash: { type: String, required: true },
  status: { type: String, enum: ["building", "ready", "partial", "unavailable"], required: true },
  reason: { type: String, default: null },
  claimToken: { type: String, default: null },
  leaseUntil: { type: Date, default: null },
  retryAfter: { type: Date, default: null },
  attempts: { type: Number, default: undefined },
  curves: { type: Schema.Types.Mixed, default: null },
  entries: { type: Schema.Types.Mixed, default: undefined },
  metrics: { type: Schema.Types.Mixed, default: null },
}, { timestamps: true, minimize: false });
schema.index({ issue: 1, baseAttempt: 1, cacheVersion: 1, scopeHash: 1 }, { unique: true });
export const IssueLabSliderGrid = model("IssueLabSliderGrid", schema);
