import { selectVikorFinalRanking } from "../../dashboard/logic/selectVikorFinalRanking.js";
import { evaluateVikorAt } from "./vikorSensitivity.js";

const row = (item, position, score) => ({
  id: item.id, name: item.name, position, score,
  formattedScore: Number(score.toPrecision(8)).toString(),
});

export function readOnlyVikorSummary(contract, execution, v) {
  if (!contract || !Number.isFinite(v) || v < 0 || v > 1) return null;
  if (v === contract.v && execution?.rawOutput?.vikorRanking != null) {
    const native = execution.rawOutput.vikorRanking;
    if (!Array.isArray(native?.alternativeIds) || !Array.isArray(native?.ranks)) return null;
    const ranking = contract.lines.map((item) => row(item,
      native.ranks[native.alternativeIds.indexOf(item.id)], 1 - item.q))
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
    const evidence = selectVikorFinalRanking({ ...execution, model: { technical: { apiModelKey: "vikor" } } }, ranking);
    return evidence && evidence.status !== "invalid" ? { official: true, ranking, evidence } : null;
  }
  const result = evaluateVikorAt(contract, v);
  if (!result?.rows?.length || result.rows.some((item, i) => i > 0
    && item.q - result.rows[i - 1].q <= 1e-10)) return null;
  const ranking = result.rows.map((item, i) => row(item, i + 1, 1 - item.q));
  return { official: false, ranking, evidence: { status: "ranked",
    leaderIds: [ranking[0].id], lastIds: [ranking.at(-1).id] } };
}
