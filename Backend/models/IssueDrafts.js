import { randomUUID } from "node:crypto";
import { Schema, model } from "mongoose";

const issueDraftSchema = new Schema({
  _id: { type: String, default: randomUUID },
  owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
  state: { type: String, enum: ["active", "completed", "discarded"], default: "active", required: true },
  version: { type: Number, min: 1, default: 1, required: true },
  wizard: { type: Schema.Types.Mixed, default: () => ({}) },
  gis: { type: Schema.Types.Mixed, default: () => ({}) },
  submission: { type: Schema.Types.Mixed, default: null },
  issue: { type: Schema.Types.ObjectId, ref: "Issue", default: null },
  issueName: { type: String, default: null },
  lastGeneration: { type: Schema.Types.Mixed, default: null },
  lastOperation: { type: String, default: null },
}, { timestamps: true, versionKey: false, minimize: false });

issueDraftSchema.index({ owner: 1 }, {
  unique: true,
  partialFilterExpression: { state: "active" },
  name: "one_active_issue_draft_per_owner",
});

export const IssueDraft = model("IssueDraft", issueDraftSchema);
