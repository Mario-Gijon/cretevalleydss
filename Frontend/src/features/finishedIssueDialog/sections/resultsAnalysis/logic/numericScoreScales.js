const unit = (v) => Number.isFinite(v) && v >= 0 && v <= 1;
export const numericScoreScales = {
  aras: () => unit,
  marcos: () => unit,
  edas: () => unit,
  waspas: (facts, criterion, value) => {
    const criteria = facts.criteria, rest = criteria.reduce((s,c) => s + (c.id === criterion.id ? 0 : c.weight), 0);
    const weights = value === criterion.weight ? criteria.map((c) => c.weight) : criteria.map((c) =>
      c.id === criterion.id ? value : (1-value) * c.weight / rest);
    const active = weights.filter((w,j) => w > 0 && criteria[j].varying === true);
    const sum = active.reduce((a,b) => a+b,0), l = facts.lambda;
    const lo = active.length ? l*sum + 1-l : 1;
    const hi = active.length ? l*2*sum + (1-l)*2**sum : 1;
    return (v) => Number.isFinite(l) && l >= 0 && l <= 1 && Number.isFinite(v) && v >= lo-3e-13 && v <= hi+3e-13;
  },
};

export function waspasChartMax(facts) {
  const total = (facts?.criteria || []).reduce((s,c) => s + c.weight, 0);
  return Math.max(2, 2*total, 2**total);
}
