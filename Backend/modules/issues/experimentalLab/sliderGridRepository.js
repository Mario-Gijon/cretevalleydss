import mongoose from "mongoose";
import { createHash } from "node:crypto";
import { IssueLabSliderGrid } from "../../../models/IssueLabSliderGrids.js";

export const SLIDER_GRID_VERSION = 1;
export const SLIDER_GRID_LIMITS = Object.freeze({
  criteria: 8, alternatives: 64, pointsPerCurve: 101, totalPoints: 909,
  topsisWork: 2_000_000, vikorWork: 500_000, bsonBytes: 4 * 1024 * 1024,
  requestMs: 8_000, totalMs: 20_000,
});

// This key is independent of the existing official snapshot and save hashes.
export function sliderGridKey(base, model) {
  const scopeHash = createHash("sha256").update(JSON.stringify([
    SLIDER_GRID_VERSION, model, base.token, base.rankingMode ?? "vikor-competition",
  ])).digest("hex");
  return { issue: base.issueId, baseAttempt: base.token.executionAttemptId,
    cacheVersion: SLIDER_GRID_VERSION, scopeHash };
}
export const gridSize = (value) => mongoose.mongo.BSON.calculateObjectSize(value);
export const readSliderGrid = (base, model) => IssueLabSliderGrid.findOne(sliderGridKey(base, model)).lean();
export async function claimSliderGrid(base, model) {
  const key = sliderGridKey(base, model);
  try {
    const result = await IssueLabSliderGrid.updateOne(key, { $setOnInsert: {
      ...key, baseStageResult: base.token.stageResultId, status: "building",
    } }, { upsert: true });
    return result.upsertedCount === 1;
  } catch (error) {
    if (error?.code === 11000) return false;
    throw error;
  }
}
export async function finishSliderGrid(base, model, result) {
  const key = sliderGridKey(base, model);
  if (gridSize({ ...key, baseStageResult: base.token.stageResultId, ...result }) + 2048 > SLIDER_GRID_LIMITS.bsonBytes) {
    result = { status: "unavailable", reason: "byte_limit", curves: null, metrics: result.metrics };
  }
  await IssueLabSliderGrid.updateOne({ ...key, status: "building" }, { $set: result });
}
