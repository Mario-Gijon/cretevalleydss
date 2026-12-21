"""MARCOS on the observed references, using exact decimal rational arithmetic."""
from fractions import Fraction

from models.shared_numeric_values import number, ratio

VARIANT = "observed-ai-aai-continuous-v1"


class MarcosDomainError(ValueError):
    """An informative, positive-weight criterion cannot be normalized."""


def numeric_marcos(matrix, weights, directions, alternative_ids, criterion_ids):
    if (not isinstance(matrix, (list, tuple)) or not matrix
            or not isinstance(weights, (list, tuple)) or not weights
            or not isinstance(directions, (list, tuple)) or len(directions) != len(weights)
            or any(d not in ("min", "max") for d in directions)
            or any(not isinstance(row, (list, tuple)) or len(row) != len(weights) for row in matrix)):
        raise ValueError("MARCOS requires a rectangular matrix, weights and criterion directions")
    n, m = len(matrix), len(weights)
    for ids, size in ((alternative_ids, n), (criterion_ids, m)):
        if (not isinstance(ids, (list, tuple)) or len(ids) != size
                or any(not isinstance(i, str) or not i for i in ids) or len(set(ids)) != size):
            raise ValueError("MARCOS requires unique matching identifiers")
    x = [[number(v, "matrix value") for v in row] for row in matrix]
    w = [number(v, "weight") for v in weights]
    if any(v < 0 or v > 1 for v in w) or not any(w):
        raise ValueError("MARCOS weights must be in [0,1] with at least one positive weight")
    states = ["inactive" if not w[j] else
              "constant" if all(row[j] == x[0][j] for row in x) else "active"
              for j in range(m)]
    retained = [j for j, state in enumerate(states) if state == "active"]
    informative = bool(retained)
    if not informative:
        retained = [j for j, state in enumerate(states) if state == "constant"]

    # Validate the columns that actually participate before any division.
    valid = True
    for j in retained:
        col = [row[j] for row in x]
        defined = all(v > 0 for v in col) if directions[j] == "min" else min(col) >= 0 and max(col) > 0
        if not defined:
            if informative:
                requirement = ("strictly positive values" if directions[j] == "min"
                               else "nonnegative values and a positive maximum")
                raise MarcosDomainError(f"MARCOS requires {requirement} for criterion {criterion_ids[j]}")
            valid = False

    ideal = [max(row[j] for row in x) if directions[j] == "max" else min(row[j] for row in x)
             for j in retained]
    anti = [min(row[j] for row in x) if directions[j] == "max" else max(row[j] for row in x)
            for j in retained]
    normalized = weighted = ideal_w = anti_w = totals = a = b = None
    k_plus = k_minus = f_plus = f_minus = None
    if valid:
        ideal_w = [w[j] for j in retained]
        a = sum(ideal_w, Fraction(0))
        if a <= 0:
            raise MarcosDomainError("MARCOS requires a positive ideal utility")
        def normalize(row):
            return [row[j] / ideal[k] if directions[j] == "max" else ideal[k] / row[j]
                    for k, j in enumerate(retained)]
        normalized = [normalize(row) for row in x]
        weighted = [[v * w[j] for v, j in zip(row, retained)] for row in normalized]
        anti_normalized = [anti[k] / ideal[k] if directions[j] == "max" else ideal[k] / anti[k]
                           for k, j in enumerate(retained)]
        anti_w = [v * w[j] for v, j in zip(anti_normalized, retained)]
        totals = [sum(row, Fraction(0)) for row in weighted]
        b = sum(anti_w, Fraction(0))
        # Algebraic cancellation gives the continuous extension at B=0 or S=0.
        # The original ratios remain undefined where their denominators vanish.
        scores = [s * (a + b) / (a*a + a*b + b*b) for s in totals]
        k_plus = [s / a for s in totals]
        k_minus = [s / b for s in totals] if b else [None] * n
        f_plus = [q / (p + q) if q is not None and p + q else None
                  for p, q in zip(k_plus, k_minus)]
        f_minus = [p / (p + q) if q is not None and p + q else None
                   for p, q in zip(k_plus, k_minus)]
        modes = ["continuous-extension" if not b or not s else "original" for s in totals]
    else:
        # A flat, undefined scale carries no preference. This is a DSS convention.
        scores = [Fraction(2, 3)] * n
        modes = ["dss-flat-convention"] * n

    order = sorted(range(n), key=lambda i: (-scores[i], alternative_ids[i]))
    ranks = [0] * n
    for p, i in enumerate(order):
        ranks[i] = ranks[order[p-1]] if p and scores[i] == scores[order[p-1]] else p + 1
    leaders = [i for i in order if ranks[i] == 1]
    last = [i for i in order if ranks[i] == ranks[order[-1]]]
    status = "no-discrimination" if len(leaders) == n else "shared-lead" if len(leaders) > 1 else "ranked"
    li, ti = ([], []) if status == "no-discrimination" else (leaders, last)
    ranking = {"version": 1, "variant": VARIANT, "alternativeIds": list(alternative_ids),
               "criterionIds": list(criterion_ids), "directions": list(directions),
               "weights": list(map(float, w)), "exactMatrix": [[ratio(v) for v in row] for row in x],
               "exactScores": [ratio(v) for v in scores], "ranks": ranks, "status": status,
               "leaderIndices": li, "lastIndices": ti,
               "leaderIds": [alternative_ids[i] for i in li], "lastIds": [alternative_ids[i] for i in ti]}
    floats = lambda row: None if row is None else [float(v) if v is not None else None for v in row]
    ratios = lambda row: None if row is None else [ratio(v) if v is not None else None for v in row]
    matrices = lambda rows: None if rows is None else [floats(row) for row in rows]
    exact_matrices = lambda rows: None if rows is None else [ratios(row) for row in rows]
    utility = {"criterionStates": states, "retainedIndices": retained, "scaleDefined": valid,
               "ideal": floats(ideal), "antiIdeal": floats(anti),
               "normalizedMatrix": matrices(normalized), "weightedMatrix": matrices(weighted),
               "exactNormalizedMatrix": exact_matrices(normalized), "exactWeightedMatrix": exact_matrices(weighted),
               "idealWeighted": floats(ideal_w), "antiIdealWeighted": floats(anti_w),
               "exactIdealWeighted": ratios(ideal_w), "exactAntiIdealWeighted": ratios(anti_w),
               "totals": floats(totals), "idealTotal": float(a) if a is not None else None,
               "antiIdealTotal": float(b) if b is not None else None,
               "exactTotals": ratios(totals), "exactIdealTotal": ratio(a) if a is not None else None,
               "exactAntiIdealTotal": ratio(b) if b is not None else None,
               "exactKPlus": ratios(k_plus), "exactKMinus": ratios(k_minus),
               "exactFPlus": ratios(f_plus), "exactFMinus": ratios(f_minus), "utilityModes": modes}
    return ranking, utility, list(map(float, scores)), order
