"""ARAS with an observed ideal, using exact decimal rational arithmetic."""
from fractions import Fraction

from models.shared_numeric_values import number, ratio


class ArasDomainError(ValueError):
    """An informative weighted criterion cannot be normalized."""


def normalized_contributions(x, weights, directions, retained, ideal):
    """Apply equations 4–9 to validated, retained columns and the observed ideal."""
    transformed = [[row[j] if directions[j] == "max" else 1 / row[j] for j in retained]
                   for row in x]
    ideal_transformed = [ideal[j] if directions[j] == "max" else 1 / ideal[j] for j in retained]
    denominators = [ideal_transformed[k] + sum(row[k] for row in transformed)
                    for k in range(len(retained))]
    normalized = [[v / denominators[k] for k, v in enumerate(row)] for row in transformed]
    ideal_normalized = [v / denominators[k] for k, v in enumerate(ideal_transformed)]
    weighted = [[v * weights[j] for v, j in zip(row, retained)] for row in normalized]
    ideal_weighted = [v * weights[j] for v, j in zip(ideal_normalized, retained)]
    return normalized, weighted, ideal_normalized, ideal_weighted, [sum(row) for row in weighted], sum(ideal_weighted)


def numeric_aras(matrix, weights, directions, alternative_ids, criterion_ids):
    if (not isinstance(matrix, (list, tuple)) or not matrix
            or not isinstance(weights, (list, tuple)) or not weights
            or not isinstance(directions, (list, tuple)) or len(directions) != len(weights)
            or any(d not in ("min", "max") for d in directions)
            or any(not isinstance(row, (list, tuple)) or len(row) != len(weights) for row in matrix)):
        raise ValueError("ARAS requires a rectangular matrix, weights and criterion directions")
    n, m = len(matrix), len(weights)
    for ids, size in ((alternative_ids, n), (criterion_ids, m)):
        if (not isinstance(ids, (list, tuple)) or len(ids) != size
                or any(not isinstance(i, str) or not i for i in ids) or len(set(ids)) != size):
            raise ValueError("ARAS requires unique matching identifiers")
    x = [[number(v, "matrix value") for v in row] for row in matrix]
    w = [number(v, "weight") for v in weights]
    if any(v < 0 or v > 1 for v in w) or not any(w):
        raise ValueError("ARAS weights must be between zero and one with at least one positive weight")
    states = ["inactive" if not w[j] else
              "constant" if all(row[j] == x[0][j] for row in x) else "active"
              for j in range(m)]
    # Match the historical removal of constant columns when variation exists.
    # A completely flat decision retains its positive-weight columns if defined.
    retained = [j for j, s in enumerate(states) if s == "active"]
    varying = bool(retained)
    if not varying:
        retained = [j for j, s in enumerate(states) if s != "inactive"]
    ideal = [max(row[j] for row in x) if directions[j] == "max" else min(row[j] for row in x)
             for j in range(m)]
    valid = True
    for j in retained:
        col = [row[j] for row in x]
        defined = (all(v > 0 for v in col) if directions[j] == "min"
                   else all(v >= 0 for v in col) and any(col))
        if not defined:
            if varying:
                raise ArasDomainError(f"ARAS requires strictly positive values for cost criterion {criterion_ids[j]}"
                                      if directions[j] == "min" else
                                      f"ARAS requires nonnegative values and a positive sum for benefit criterion {criterion_ids[j]}")
            valid = False
    normalized = weighted = ideal_normalized = ideal_weighted = totals = ideal_total = None
    if valid:
        normalized, weighted, ideal_normalized, ideal_weighted, totals, ideal_total = normalized_contributions(
            x, w, directions, retained, ideal)
        if ideal_total <= 0:
            raise ArasDomainError("ARAS requires a positive ideal utility")
        scores = [v / ideal_total for v in totals]
    else:
        # Equality with the ideal is a DSS convention for an undefined flat scale.
        scores = [Fraction(1)] * n
    order = sorted(range(n), key=lambda i: (-scores[i], alternative_ids[i]))
    ranks = [0] * n
    for p, i in enumerate(order):
        ranks[i] = ranks[order[p-1]] if p and scores[i] == scores[order[p-1]] else p + 1
    leaders = [i for i in order if ranks[i] == 1]
    last = [i for i in order if ranks[i] == ranks[order[-1]]]
    status = "no-discrimination" if len(leaders) == n else "shared-lead" if len(leaders) > 1 else "ranked"
    floats = lambda row: [float(v) for v in row] if row is not None else None
    matrix_floats = lambda rows: [floats(row) for row in rows] if rows is not None else None
    return {
        "version": 1, "alternativeIds": list(alternative_ids), "criterionIds": list(criterion_ids),
        "directions": list(directions), "weights": floats(w), "exactMatrix": [[ratio(v) for v in row] for row in x],
        "exactScores": [ratio(v) for v in scores], "ranks": ranks, "status": status,
        "leaderIndices": [] if status == "no-discrimination" else leaders,
        "lastIndices": [] if status == "no-discrimination" else last,
    }, {
        "criterionStates": states, "retainedIndices": retained, "ideal": floats(ideal),
        "scaleDefined": valid, "normalizedMatrix": matrix_floats(normalized),
        "weightedMatrix": matrix_floats(weighted), "idealNormalized": floats(ideal_normalized),
        "idealWeighted": floats(ideal_weighted), "totals": floats(totals),
        "idealTotal": float(ideal_total) if ideal_total is not None else None,
        "exactTotals": [ratio(v) for v in totals] if totals is not None else None,
        "exactIdealTotal": ratio(ideal_total) if ideal_total is not None else None,
    }, floats(scores), order
