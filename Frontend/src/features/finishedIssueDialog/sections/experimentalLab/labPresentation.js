export const formatLabScore = (score) => Number.isFinite(score) ? String(Number(score.toPrecision(6))) : "—";
