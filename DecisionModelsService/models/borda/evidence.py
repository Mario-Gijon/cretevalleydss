"""Evidence for the existing unweighted positional Borda implementation.

The provider uses double argsort, including for equal criterion values. Such
positions depend on array order. Only strict columns support positional claims.
"""
import math


def number(value):
    return type(value) in (int, float) and math.isfinite(value)


def build_borda_evidence(raw, alternative_ids, criterion_ids, directions):
    n, m = len(alternative_ids), len(criterion_ids)
    if (n < 2 or not m or len(set(alternative_ids)) != n or len(set(criterion_ids)) != m
            or len(directions) != m or any(d not in ("min", "max") for d in directions)):
        return None
    matrix = raw.get("collective_matrix")
    if (not isinstance(matrix, list) or len(matrix) != n
            or any(not isinstance(row, list) or len(row) != m
                   or not all(number(x) for x in row) for row in matrix)):
        return None
    retained = [j for j in range(m) if any(row[j] != matrix[0][j] for row in matrix[1:])] or list(range(m))
    if raw.get("matrix_used") != [[row[j] for j in retained] for row in matrix]:
        return None
    scores, order = raw.get("collective_scores"), raw.get("collective_ranking")
    if (not isinstance(scores, list) or len(scores) != n or not all(number(x) for x in scores)
            or not isinstance(order, list) or len(order) != n
            or any(type(i) is not int for i in order) or set(order) != set(range(n))
            or any(scores[a] < scores[b] for a, b in zip(order, order[1:]))):
        return None
    evidence = {
        "version": 1, "alternativeIds": list(alternative_ids),
        "criterionIds": list(criterion_ids), "directions": list(directions),
        "retainedCriterionIds": [criterion_ids[j] for j in retained],
        "scores": list(scores), "order": list(order),
    }
    # The native double argsort assigns distinct positions even to equal values.
    # Do not interpret those positions as evidence of a preference.
    if any(len({row[j] for row in matrix}) != n for j in retained):
        return {**evidence, "status": "criterion-ties"}
    points = [[0] * len(retained) for _ in range(n)]
    for col, j in enumerate(retained):
        ordered = sorted(range(n), key=lambda i: matrix[i][j], reverse=directions[j] == "max")
        for position, i in enumerate(ordered):
            points[i][col] = n - position
    if [sum(row) for row in points] != scores:
        return None
    status = "strict" if len(set(scores)) == n else "shared-points"
    return {**evidence, "status": status, "points": points}
