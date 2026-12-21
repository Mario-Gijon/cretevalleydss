"""Exact decimal EDAS for numeric collective matrices (2015, equations 3–14)."""
from fractions import Fraction
import math
from numbers import Real


class EdasDomainError(ValueError):
    """The published distance is undefined for an informative active column."""


def number(value, field="value"):
    if isinstance(value, bool) or not isinstance(value, Real) or not math.isfinite(value):
        raise ValueError(f"{field} must be a finite number")
    return value if isinstance(value, Fraction) else Fraction(str(value))


def ratio(value):
    return f"{value.numerator}/{value.denominator}"


def numeric_edas(matrix, weights, directions, alternative_ids=None):
    if (not isinstance(matrix, (list, tuple)) or not matrix or not isinstance(weights, (list, tuple))
            or not weights or not isinstance(directions, (list, tuple)) or len(directions) != len(weights)
            or any(d not in ("min", "max") for d in directions)
            or any(not isinstance(row, (list, tuple)) or len(row) != len(weights) for row in matrix)):
        raise ValueError("EDAS requires a rectangular matrix, weights and criterion directions")
    x = [[number(v, "matrix value") for v in row] for row in matrix]
    w = [number(v, "weight") for v in weights]
    if any(v < 0 or v > 1 for v in w) or not any(w):
        raise ValueError("EDAS weights must be between zero and one with at least one positive weight")
    n, m = len(x), len(w)
    if alternative_ids is not None and (len(alternative_ids) != n or len(set(alternative_ids)) != n):
        raise ValueError("EDAS requires unique matching alternative identifiers")
    means = [sum(row[j] for row in x) / n for j in range(m)]
    states = []
    for j in range(m):
        if not w[j]:
            states.append("inactive")
        elif all(row[j] == x[0][j] for row in x):
            states.append("constant")
        elif means[j] <= 0:
            raise EdasDomainError(f"EDAS requires a strictly positive average for informative criterion {j + 1}")
        else:
            states.append("active")
    pda, nda = [], []
    for row in x:
        p, q = [], []
        for j, state in enumerate(states):
            delta = ((row[j] - means[j]) * (1 if directions[j] == "max" else -1) / means[j]
                     if state == "active" else Fraction(0))
            p.append(max(Fraction(0), delta))
            q.append(max(Fraction(0), -delta))
        pda.append(p)
        nda.append(q)
    sp = [sum(a*b for a, b in zip(row, w)) for row in pda]
    sn = [sum(a*b for a, b in zip(row, w)) for row in nda]
    max_p, max_n = max(sp), max(sn)
    if not max_p and not max_n:
        # Symmetric DSS extension for an entirely non-discriminating decision.
        nsp = nsn = None
        scores = [Fraction(1, 2)] * n
    else:
        if not max_p or not max_n:
            raise ValueError("EDAS normalization is undefined")
        nsp, nsn = [v / max_p for v in sp], [1 - v / max_n for v in sn]
        scores = [(a+b)/2 for a, b in zip(nsp, nsn)]
    order = sorted(range(n), key=lambda i: (-scores[i], alternative_ids[i] if alternative_ids is not None else i))
    ranks = [0] * n
    for position, i in enumerate(order, 1):
        ranks[i] = ranks[order[position - 2]] if position > 1 and scores[i] == scores[order[position - 2]] else position
    leaders = [i for i in order if ranks[i] == 1]
    last = [i for i in order if scores[i] == scores[order[-1]]]
    status = "no-discrimination" if len(leaders) == n else "shared-lead" if len(leaders) > 1 else "ranked"
    floats = lambda values: [float(v) for v in values]
    return {"averages": floats(means), "criterionStates": states,
            "pda": [floats(r) for r in pda], "nda": [floats(r) for r in nda],
            "sp": floats(sp), "sn": floats(sn), "nsp": floats(nsp) if nsp is not None else None,
            "nsn": floats(nsn) if nsn is not None else None,
            "exactSp": [ratio(v) for v in sp], "exactSn": [ratio(v) for v in sn],
            "scores": floats(scores), "order": order, "ranks": ranks, "status": status,
            "exactScores": [ratio(v) for v in scores],
            "leaderIndices": [] if status == "no-discrimination" else leaders,
            "lastIndices": [] if status == "no-discrimination" else last}
