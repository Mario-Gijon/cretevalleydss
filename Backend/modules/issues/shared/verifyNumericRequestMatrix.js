import { add, div, mul, cmp, sum, encode, fromNumber } from "./exactRational.js";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const keysMatch = (value, ids) => value && typeof value === "object" && !Array.isArray(value)
  && same(Object.keys(value).sort(), [...ids].sort());
const subtract = ([a, b], [c, d]) => add([a, b], [-c, d]);

function expertValue(value, criterion) {
  const domain = criterion.expressionDomain, definition = domain?.definition;
  if (!["numericContinuous", "numericDiscrete"].includes(domain?.typeKey)) throw new Error();
  let v = fromNumber(value);
  const low = fromNumber(definition?.min), high = fromNumber(definition?.max);
  if (cmp(v, low) < 0 || cmp(v, high) > 0) throw new Error();
  if (domain.typeKey === "numericDiscrete") {
    const step = fromNumber(definition?.step);
    if (step[0] <= 0n) throw new Error();
    const [n, d] = div(subtract(v, low), step);
    const nearest = (2n * n + d) / (2n * d);
    const delta = n - nearest * d;
    if ((delta < 0n ? -delta : delta) * 1000000000n > d) throw new Error();
    v = add(low, mul([nearest, 1n], step));
  }
  return v;
}

// Reconstruct the native equal-expert collective matrix from the frozen
// request. Objective cells in v2 are recorded directly by the native contract.
export function matchesNumericRequestMatrix(request, evidence) {
  try {
    if (Buffer.byteLength(JSON.stringify(request)) > 4 * 1024 * 1024) return false;
    const context = request.context, alternatives = context.alternatives, criteria = context.criteria;
    const version = context.issue.inputContractVersion ?? 1, evaluations = request.evaluations;
    if (![1, 2].includes(version) || !Array.isArray(evaluations) || evaluations.length > 256
      || !same(alternatives.map(a => a.id), evidence.alternativeIds)
      || !same(criteria.map(c => c.id), evidence.criterionIds)) return false;
    const ids = alternatives.map(a => a.id);
    const expertCriteria = criteria.filter(c => version === 1 || c.evaluationMode === "expert");
    if (version === 2 && criteria.some(c => !["expert", "objective"].includes(c.evaluationMode))) return false;
    if (Boolean(expertCriteria.length) !== Boolean(evaluations.length)) return false;
    const experts = new Set();
    for (const evaluation of evaluations) {
      const id = evaluation.expert?.id || evaluation.expert?.email || evaluation.expert?.name;
      if (!id || experts.has(id) || !keysMatch(evaluation.payload, ids)
        || ids.some(a => !keysMatch(evaluation.payload[a], expertCriteria.map(c => c.id)))) return false;
      experts.add(id);
    }
    if (version === 2 && criteria.some(c => c.evaluationMode === "objective" && !keysMatch(c.objectiveValues, ids))) return false;
    const matrix = alternatives.map(a => criteria.map(c => {
      if (version === 2 && c.evaluationMode === "objective") return fromNumber(c.objectiveValues[a.id]);
      return div(sum(evaluations.map(e => expertValue(e.payload[a.id][c.id], c))), [BigInt(evaluations.length), 1n]);
    }));
    return same(matrix.map(row => row.map(encode)), evidence.exactMatrix);
  } catch { return false; }
}
