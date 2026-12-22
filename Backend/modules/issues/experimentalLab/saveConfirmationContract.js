import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { AppError } from "../../../utils/common/errors.js";
import { SAVE_CAPABILITIES } from "./saveCapabilityRegistry.js";

export function requireSaveCapability(issue, version = 1) {
  const entry = Object.hasOwn(SAVE_CAPABILITIES, issue?.apiModelKey) ? SAVE_CAPABILITIES[issue.apiModelKey] : null;
  const capability = issue?.experimentalLabCapability;
  if (!entry || version !== entry.version || capability?.version !== entry.version
    || capability?.contract !== entry.capability || Object.keys(capability).length !== 2
    || issue.enableExperimentalLab !== true || issue.active !== false || issue.currentStage !== "finished") {
    throw new AppError("This issue does not support saving this Experimental Lab scenario.", {
      statusCode: 409, code: "LAB_SCENARIO_UNSUPPORTED",
    });
  }
  return entry;
}

const stable = value => Array.isArray(value) ? value.map(stable)
  : value !== null && typeof value === "object"
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value;
const digest = value => createHash("sha256").update(JSON.stringify(stable(JSON.parse(JSON.stringify(value))))).digest("hex");
export const confirmationOutcomeDigest = outcome => digest([
  outcome.scores, outcome.ranking, outcome.ranks, outcome.discriminates,
  ...(outcome.edasEvidence ? [outcome.edasEvidence] : []),
  ...(outcome.modelEvidence ? [outcome.modelEvidence] : []),
]);
const stale = () => { throw new AppError("The Lab confirmation has expired or changed. Calculate it again.", {
  statusCode: 409, code: "LAB_PREVIEW_STALE",
}); };
function signature(payload) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new AppError("Lab confirmation is unavailable.", { statusCode: 503, code: "LAB_UNAVAILABLE" });
  return createHmac("sha256", secret).update("private-lab-save-confirmation-v1\0").update(payload).digest();
}
export const confirmationSnapshotDigest = base => digest([base.token, base.rankingMode, base.officialAttempt.request.body]);
function binding({ issue, base, userId, vector, version = 1 }) {
  const capability = requireSaveCapability(issue, version);
  if (!userId || String(issue._id) !== base.issueId || String(issue.model) !== base.token.modelId) return stale();
  return [String(userId), String(issue._id), capability.modelKey, capability.capability, capability.version,
    confirmationSnapshotDigest(base), digest(base.criterionIds.map((id, i) => [id, vector.weights[i]])), vector.hash];
}
export function signSaveConfirmation(args) {
  const payload = Buffer.from(JSON.stringify([...binding(args), confirmationOutcomeDigest(args.outcome),
    (args.now ?? Date.now()) + 15 * 60_000])).toString("base64url");
  return `${payload}.${signature(payload).toString("base64url")}`;
}
export function verifySaveConfirmation(token, args) {
  const expectedBinding = binding(args);
  if (typeof token !== "string" || token.length > 1024 || !/^[\w-]+\.[\w-]+$/.test(token)) return stale();
  const [payload, mac] = token.split(".");
  const actual = Buffer.from(mac, "base64url"), expected = signature(payload);
  if (actual.length !== expected.length || actual.toString("base64url") !== mac
    || !timingSafeEqual(actual, expected)) return stale();
  let decoded;
  try { decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); } catch { return stale(); }
  if (!Array.isArray(decoded) || decoded.length !== expectedBinding.length + 2
    || expectedBinding.some((value, i) => decoded[i] !== value)
    || typeof decoded[8] !== "string" || !/^[a-f\d]{64}$/.test(decoded[8])
    || !Number.isSafeInteger(decoded[9]) || decoded[9] <= (args.now ?? Date.now())) return stale();
  return { outcomeDigest: decoded[8], expiresAt: decoded[9], snapshotDigest: expectedBinding[5] };
}
export function assertConfirmationOutcome(outcome, expected) {
  if (confirmationOutcomeDigest(outcome) !== expected) return stale();
}
export function assertConfirmationCurrent(base, confirmation) {
  if (confirmationSnapshotDigest(base) !== confirmation.snapshotDigest || confirmation.expiresAt <= Date.now()) return stale();
}
