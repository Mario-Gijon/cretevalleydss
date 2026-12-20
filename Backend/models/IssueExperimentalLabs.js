import { Schema, model } from "mongoose";

const labSchema = new Schema({
  issue: { type: Schema.Types.ObjectId, ref: "Issue", required: true },
  baseAttempt: { type: Schema.Types.ObjectId, ref: "IssueExecutionAttempt", required: true },
  baseStageResult: { type: Schema.Types.ObjectId, ref: "IssueStageResult", required: true },
  snapshotHash: { type: String, required: true },
  contract: { type: String, required: true },
  status: { type: String, enum: ["ready", "partial", "unavailable"], required: true },
  reason: { type: String, default: null },
  entries: { type: [Schema.Types.Mixed], default: [] },
  claims: { type: [Schema.Types.Mixed], default: [] },
  revision: { type: Number, default: 0 },
}, { timestamps: true, minimize: false });
labSchema.index({ issue: 1, baseAttempt: 1 }, { unique: true });
export const IssueExperimentalLab = model("IssueExperimentalLab", labSchema);
