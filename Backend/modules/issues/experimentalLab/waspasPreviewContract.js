import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { AppError } from "../../../utils/common/errors.js";

const stale = () => { throw new AppError("The WASPAS preview has expired or changed. Calculate it again.", {
  statusCode: 409, code: "LAB_PREVIEW_STALE",
}); };
const sign = (payload, purpose) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new AppError("WASPAS confirmation is unavailable.", { statusCode: 503, code: "LAB_UNAVAILABLE" });
  return createHmac("sha256", secret).update("waspas-lab-" + purpose + "-v1\0").update(payload).digest();
};
export const waspasOutcomeHash = outcome => createHash("sha256")
  .update(JSON.stringify([outcome.scores, outcome.ranks, outcome.ranking, outcome.status])).digest("hex");

function signProof(purpose, { base, variant, userId, outcome, now = Date.now() }) {
  const payload = Buffer.from(JSON.stringify([String(userId), base.token.snapshotHash, variant.hash,
    waspasOutcomeHash(outcome), now + 15 * 60_000])).toString("base64url");
  return `${payload}.${sign(payload, purpose).toString("base64url")}`;
}
function verifyProof(purpose, token, { base, variant, userId, now = Date.now() }) {
  if (typeof token !== "string" || token.length > 1024 || !/^[\w-]+\.[\w-]+$/.test(token)) return stale();
  const [payload, mac] = token.split("."), actual = Buffer.from(mac, "base64url"), expected = sign(payload, purpose);
  if (actual.length !== expected.length || actual.toString("base64url") !== mac || !timingSafeEqual(actual, expected)) return stale();
  let decoded;
  try { decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); } catch { return stale(); }
  if (!Array.isArray(decoded) || decoded.length !== 5 || decoded[0] !== String(userId)
    || decoded[1] !== base.token.snapshotHash || decoded[2] !== variant.hash
    || typeof decoded[3] !== "string" || !/^[a-f\d]{64}$/.test(decoded[3])
    || !Number.isFinite(decoded[4]) || decoded[4] <= now) return stale();
  return decoded[3];
}
export const signWaspasPreview = args => signProof("preview", args);
export const verifyWaspasPreview = (token, args) => verifyProof("preview", token, args);
export const signWaspasConfirmation = args => signProof("confirmation", args);
export const verifyWaspasConfirmation = (token, args) => verifyProof("confirmation", token, args);
