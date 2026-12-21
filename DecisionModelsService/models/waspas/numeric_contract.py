"""DSS range-normalized WASPAS. See docs/DSS-4-waspas-evidence.md."""
from decimal import Decimal, localcontext
from fractions import Fraction

from models.shared_numeric_values import number, ratio

PRECISION = 60
TIE_TOLERANCE = Decimal("1e-28")
VARIANT = "dss-range-1-to-2-v1"


def decimal(value):
    return Decimal(value.numerator) / Decimal(value.denominator)


def rank_scores(scores, alternative_ids):
    """Group against the highest score in each group, avoiding chained ties."""
    by_score = sorted(range(len(scores)), key=lambda i: (-scores[i], alternative_ids[i]))
    groups = []
    for i in by_score:
        if not groups or abs(scores[groups[-1][0]] - scores[i]) > TIE_TOLERANCE * max(Decimal(1), abs(scores[groups[-1][0]])):
            groups.append([])
        groups[-1].append(i)
    groups = [sorted(group, key=lambda i: alternative_ids[i]) for group in groups]
    order = [i for group in groups for i in group]
    ranks, position = [0] * len(scores), 1
    for group in groups:
        for i in group:
            ranks[i] = position
        position += len(group)
    return groups, order, ranks


def prepare(matrix, directions, alternative_ids, criterion_ids):
    m = len(criterion_ids)
    if (not matrix or not m or len(directions) != m or any(d not in ("min", "max") for d in directions)
            or len(alternative_ids) != len(matrix) or any(len(row) != m for row in matrix)
            or any(not isinstance(i, str) or not i for i in list(alternative_ids) + list(criterion_ids))
            or len(set(alternative_ids)) != len(matrix) or len(set(criterion_ids)) != m):
        raise ValueError("WASPAS requires a rectangular matrix and unique matching identifiers")
    x = [[number(v, "matrix value") for v in row] for row in matrix]
    bounds = [(min(row[j] for row in x), max(row[j] for row in x)) for j in range(m)]
    normalized = [[None if lo == hi else 1 + ((row[j] - lo) if directions[j] == "max" else (hi - row[j])) / (hi - lo)
                   for j, (lo, hi) in enumerate(bounds)] for row in x]
    with localcontext() as ctx:
        ctx.prec = PRECISION
        logs = [[None if v is None else decimal(v).ln() for v in row] for row in normalized]
    return x, normalized, logs, list(directions)


def evaluate(prepared, weights, lambda_value, alternative_ids, criterion_ids):
    x, normalized, logs, directions = prepared
    w = [number(v, "weight") for v in weights]
    lam = number(lambda_value, "lambda")
    if len(w) != len(criterion_ids) or any(v < 0 or v > 1 for v in w) or not any(w) or not 0 <= lam <= 1:
        raise ValueError("WASPAS requires weights in [0,1] with a positive weight and lambda in [0,1]")
    states = ["inactive" if not w[j] else "constant" if normalized[0][j] is None else "active"
              for j in range(len(w))]
    retained = [j for j, state in enumerate(states) if state == "active"]
    # Fixed identifier order makes decimal accumulation invariant to column permutations.
    calculation_order = sorted(retained, key=lambda j: criterion_ids[j])
    with localcontext() as ctx:
        ctx.prec = PRECISION
        if retained:
            sums = [decimal(sum((row[j] * w[j] for j in retained), Fraction(0))) for row in normalized]
            products = [sum((logs[i][j] * decimal(w[j]) for j in calculation_order), Decimal(0)).exp()
                        for i in range(len(x))]
            l = decimal(lam)
            scores = [l * a + (1 - l) * g for a, g in zip(sums, products)]
        else:
            # No positive-weight column has a defined, discriminating range.
            sums = products = scores = [Decimal(1)] * len(x)
        groups, order, ranks = rank_scores(scores, alternative_ids)
        status = "no-discrimination" if len(groups) == 1 else "shared-lead" if len(groups[0]) > 1 else "ranked"
        leaders, last = ([], []) if len(groups) == 1 else (groups[0], groups[-1])
        floats = lambda values: [float(v) for v in values]
        encoded = lambda values: [format(v, "f") for v in values]
        evidence = {"version": 1, "variant": VARIANT, "alternativeIds": list(alternative_ids),
            "criterionIds": list(criterion_ids), "directions": directions,
            "weights": floats(w), "lambda": float(lam), "tolerance": "1e-28",
            "exactMatrix": [[ratio(v) for v in row] for row in x],
            "scoreDecimals": encoded(scores), "ranks": ranks, "status": status,
            "leaderIndices": leaders, "lastIndices": last,
            "leaderIds": [alternative_ids[i] for i in leaders], "lastIds": [alternative_ids[i] for i in last]}
        components = {"criterionStates": states, "retainedIndices": retained, "scaleDefined": bool(retained),
            "effectiveWeight": float(sum((w[j] for j in retained), Fraction(0))),
            "normalizedMatrix": [[float(v) if v is not None else None for v in row] for row in normalized],
            "exactNormalizedMatrix": [[ratio(v) if v is not None else None for v in row] for row in normalized],
            "wsm": floats(sums), "wpm": floats(products), "combined": floats(scores),
            "wsmDecimals": encoded(sums), "wpmDecimals": encoded(products)}
        return evidence, components, floats(scores), order
