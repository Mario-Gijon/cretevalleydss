"""DSS reference flows on the configured diagonal of the raw weight box.

This is a deterministic DSS ranking convention. It is not the GAIA Human
Brain projection and does not assign probabilities to admissible weights.
"""
from fractions import Fraction
import math

from models.shared_numeric_values import number

VARIANT = "dss-diagonal-midpoint-net-flow-v1"
TIE_TOLERANCE = 1e-12
FUNCTIONS = {f"t{i}" for i in range(1, 8)}
PATH_STEPS = 20


def preference(d, function, q, p, s):
    """One-sided preference. All thresholds and differences use criterion units."""
    if d <= 0:
        return Fraction(0)
    if function == "t1":
        return Fraction(1)
    if function == "t2":
        return Fraction(int(d > q))
    if function == "t3":
        return min(d / p, Fraction(1)) if p else Fraction(1)
    if function == "t4":
        return Fraction(0) if d <= q else Fraction(1, 2) if d <= p else Fraction(1)
    if function == "t5":
        return Fraction(0) if d <= q else min((d-q)/(p-q), Fraction(1)) if p > q else Fraction(1)
    if function == "t6":
        # Avoid overflow in the squared ratio and cancellation near zero.
        r = d / s
        return Fraction(1) if r > 40 else Fraction(str(-math.expm1(-float(r)**2 / 2)))
    if function == "t7":
        return Fraction(1) if d >= s else Fraction(str(math.sqrt(float(d/s))))
    raise ValueError("Unsupported preference function")


def parameters(q, p, s, functions, lower, upper, iterations, m):
    if any(not isinstance(v, (list, tuple)) or len(v) != m for v in (q, p, s, functions, lower, upper)):
        raise ValueError("PROMETHEE VI requires one parameter value per criterion")
    q, p, s, lower, upper = [[number(v, "parameter") for v in a] for a in (q, p, s, lower, upper)]
    if any(v < 0 for a in (q, p, s, lower, upper) for v in a):
        raise ValueError("Thresholds and weight bounds must be nonnegative")
    if any(l > u for l, u in zip(lower, upper)) or not any(upper):
        raise ValueError("Weight bounds must be ordered with positive possible weight mass")
    if any(f not in FUNCTIONS for f in functions):
        raise ValueError("Unsupported preference function")
    for f, qj, pj, sj in zip(functions, q, p, s):
        # Zero-width T3/T5 and zero S in T7 are right-hand jumps.
        if f in ("t4", "t5") and pj < qj:
            raise ValueError("T4 and T5 require P >= Q")
        if f == "t6" and sj <= 0:
            raise ValueError("T6 requires S > 0")
    count = number(iterations, "iterations")
    if count.denominator != 1 or count < 1:
        raise ValueError("Iterations must be a positive integer")
    return q, p, s, lower, upper, int(count)


def normalized_at(lower, upper, t):
    w = [l + (u-l)*t for l, u in zip(lower, upper)]
    total = sum(w)
    return [v/total for v in w] if total else None


def _digamma_difference(z, count, digamma):
    if z < 20:
        return float(digamma(z + count) - digamma(z))
    v = 1 / z
    other = (1/z) / (1 + count/z) if math.isfinite(count/z) else 0.0
    ratio = count / z
    log_term = math.log1p(ratio) if math.isfinite(ratio) else math.log(count) - math.log(z) + math.log1p(z/count)
    # First four terms of the asymptotic expansion for psi.
    return (log_term + (v-other)/2 + (v*v-other*other)/12
            - (v**4-other**4)/120 + (v**6-other**6)/252)


def midpoint_weights(lower, upper, count):
    """Mean of normalized midpoint weights, with no +1 in interval widths."""
    if lower == upper or all(l == u for l, u in zip(lower, upper)):
        return normalized_at(lower, upper, Fraction(1, 2))
    if not any(lower):
        return [v/sum(upper) for v in upper]
    # The normalized vector is a convex combination of L/sum(L) and
    # (U-L)/sum(U-L). Compute the same discrete midpoint sum using digamma
    # for very large iteration counts, avoiding unbounded work.
    a, b = sum(lower), sum(u-l for l, u in zip(lower, upper))
    if count <= 10000:
        values = [float(a / (a + b*Fraction(2*i+1, 2*count))) for i in range(count)]
        alpha = math.fsum(values) / count
    else:
        # alpha = (psi(N/r + 1/2 + N) - psi(N/r + 1/2)) / r.
        # Evaluate the difference directly for small z and asymptotically
        # for large z, where subtracting two digammas loses precision.
        from scipy.special import digamma
        if b <= a:
            r = float(b/a)
            if count > 10**12:
                # Midpoint error for 1/(1+r*t), r<=1, is at most
                # r²/(12*N²), below double precision here.
                alpha = math.log1p(r)/r if r else 1.0
            elif r < 1e-5:
                alpha = 1 - r/2 + r*r*(1/3 - 1/(12*count*count))
            else:
                z = count/r + .5
                diff = _digamma_difference(z, count, digamma)
                alpha = diff/r
        else:
            h = float(a/b)
            if not h:
                alpha = 0.0
            else:
                z = count*h + .5
                alpha = h * _digamma_difference(z, count, digamma)
    if not -1e-14 <= alpha <= 1+1e-14:
        raise ArithmeticError("Invalid midpoint weight coefficient")
    alpha = min(1.0, max(0.0, alpha))
    return [float(l/a)*alpha + float((u-l)/b)*(1-alpha) for l, u in zip(lower, upper)]


def rank_scores(scores, ids):
    # Group against the first score of each group. ID order only presents ties.
    order = sorted(range(len(ids)), key=lambda i: (-scores[i], ids[i]))
    groups = []
    for i in order:
        if not groups or abs(scores[i] - scores[groups[-1][0]]) > TIE_TOLERANCE:
            groups.append([i])
        else:
            groups[-1].append(i)
    order = [i for group in groups for i in sorted(group, key=lambda i: ids[i])]
    ranks, position = [0]*len(ids), 1
    for group in groups:
        for i in group:
            ranks[i] = position
        position += len(group)
    return order, ranks


def numeric_promethee(matrix, q, p, s, functions, lower, upper, iterations, alternative_ids, criterion_ids):
    n, m = len(alternative_ids), len(criterion_ids)
    if (n < 2 or not m or len(set(alternative_ids)) != n or len(set(criterion_ids)) != m
            or any(not isinstance(i, str) or not i for i in list(alternative_ids)+list(criterion_ids))
            or len(matrix) != n or any(not isinstance(row, (list, tuple)) or len(row) != m for row in matrix)):
        raise ValueError("PROMETHEE VI requires at least two alternatives and unique matching IDs")
    x = [[number(v, "matrix value") for v in row] for row in matrix]
    q, p, s, lower, upper, iterations = parameters(q, p, s, functions, lower, upper, iterations, m)
    weights = list(map(float, midpoint_weights(lower, upper, iterations)))
    if any(w < 0 or w > 1+1e-12 for w in weights) or abs(math.fsum(weights)-1) > 1e-12:
        raise ArithmeticError("Invalid normalized reference weights")
    # Keep quadratic evidence only for bounded sizes. The flows themselves
    # are accumulated directly, so larger inputs need O(n*m) working storage.
    keep_preferences = m*n*n <= 100000
    keep_reference = n*n <= 10000
    prefs = [[[0.0]*n for _ in range(n)] for _ in range(m)] if keep_preferences else None
    reference = [[0.0]*n for _ in range(n)] if keep_reference else None
    flows = [[Fraction(0) for _ in range(m)] for _ in range(n)]
    for a in range(n):
        for b in range(a+1, n):
            ab, ba = [], []
            for j in range(m):
                forward = preference(x[a][j]-x[b][j], functions[j], q[j], p[j], s[j])
                reverse = preference(x[b][j]-x[a][j], functions[j], q[j], p[j], s[j])
                flows[a][j] += (forward-reverse)/(n-1)
                flows[b][j] -= (forward-reverse)/(n-1)
                if prefs is not None:
                    prefs[j][a][b], prefs[j][b][a] = float(forward), float(reverse)
                if reference is not None:
                    ab.append(weights[j]*float(forward))
                    ba.append(weights[j]*float(reverse))
            if reference is not None:
                reference[a][b], reference[b][a] = math.fsum(ab), math.fsum(ba)
    def evaluate(w):
        if w is None:
            return None
        return [math.fsum(float(flows[a][j])*float(w[j]) for j in range(m)) for a in range(n)]

    scores = evaluate(weights)
    order, ranks = rank_scores(scores, alternative_ids)
    leaders = [i for i in order if ranks[i] == 1]
    last = [i for i in order if ranks[i] == ranks[order[-1]]]
    status = "no-discrimination" if len(leaders) == n else "shared-lead" if len(leaders) > 1 else "ranked"
    li, ti = ([], []) if status == "no-discrimination" else (leaders, last)
    path = []
    for k in range(PATH_STEPS+1):
        t = Fraction(k, PATH_STEPS)
        w = normalized_at(lower, upper, t)
        values = evaluate(w)
        path.append({"t": float(t), "scores": values,
                     "ranks": rank_scores(values, alternative_ids)[1] if values is not None else None})
    ranking = {"version": 1, "variant": VARIANT, "alternativeIds": list(alternative_ids),
               "criterionIds": list(criterion_ids), "matrix": [[float(v) for v in row] for row in x],
               "parameters": {"q": list(map(float, q)), "p": list(map(float, p)), "s": list(map(float, s)),
                              "f": list(functions), "lower": list(map(float, lower)),
                              "upper": list(map(float, upper)), "iterations": iterations},
               "referenceWeights": weights, "scores": scores, "ranks": ranks, "order": order,
               "status": status, "leaderIds": [alternative_ids[i] for i in li],
               "lastIds": [alternative_ids[i] for i in ti]}
    evidence = {"version": 1, "criterionFlows": [[float(v) for v in row] for row in flows],
                "preferenceMatrices": prefs, "referencePreferences": reference,
                "omitted": {"preferenceMatrices": prefs is None, "referencePreferences": reference is None},
                "pathSamples": path}
    return ranking, evidence
