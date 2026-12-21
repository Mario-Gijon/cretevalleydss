"""Verify the stored native evidence with rational arithmetic, without running a model."""
from fractions import Fraction
import math


def exact_evidence(matrix, weights, directions, v):
    x = [[Fraction(str(value)) for value in row] for row in matrix]
    w, v = [Fraction(str(value)) for value in weights], Fraction(str(v))
    bounds = [(min(col), max(col)) for col in zip(*x)]
    losses = [[weight * ((hi - value) if direction == 'max' else (value - lo)) / (hi - lo)
               if hi != lo else Fraction(0)
               for value, weight, direction, (lo, hi) in zip(row, w, directions, bounds)] for row in x]
    s, r = [sum(row) for row in losses], [max(row) for row in losses]
    ds, dr = max(s) - min(s), max(r) - min(r)
    s_min, r_min = min(s), min(r)
    ns = [(value - s_min) / ds if ds else Fraction(0) for value in s]
    nr = [(value - r_min) / dr if dr else Fraction(0) for value in r]
    q = [v * a + (1 - v) * b for a, b in zip(ns, nr)]
    flat = (any(lo == hi and weight > 0 for (lo, hi), weight in zip(bounds, w))
            or (v > 0 and not ds) or (v < 1 and not dr))
    order = sorted(range(len(q)), key=q.__getitem__)
    ranks = [1 + sum(other < value for other in q) for value in q]
    first, second = order[:2]
    threshold = Fraction(1, len(q) - 1)
    c1 = q[second] - q[first] >= threshold
    c2 = s[first] == min(s) or r[first] == min(r)
    members = None if flat or len(set(q)) == 1 else (
        [i for i in order if q[i] - q[first] < threshold] if not c1 else
        [first] if c2 else None if len(q) > 2 and q[second] == q[order[2]] else [first, second])
    return dict(s=s, r=r, q=q, ns=ns, nr=nr, losses=losses, ranks=ranks, order=order,
                flat=flat, c1=c1, c2=c2, threshold=threshold, members=members)


def verify_native(raw, matrix, weights, directions, v, ids):
    """Return exact facts only when the stored ranking and solution agree."""
    data = exact_evidence(matrix, weights, directions, v)
    marker = raw.get('vikorRanking')
    if (not isinstance(marker, dict) or type(marker.get('version')) is not int or marker['version'] != 1
            or marker.get('alternativeIds') != ids
            or any(not isinstance(marker.get(key), list) or any(type(i) is not int for i in marker[key])
                   for key in ('ranks', 'leaderIndices', 'lastIndices'))):
        return None
    ranks, order = data['ranks'], data['order']
    leaders = [i for i in order if ranks[i] == 1]
    last = [i for i in order if ranks[i] == max(ranks)]
    status = 'no-discrimination' if len(leaders) == len(ids) else 'shared-lead' if len(leaders) > 1 else 'ranked'
    if status == 'no-discrimination':
        leaders, last = [], []
    if (marker.get('ranks') != ranks or marker.get('status') != status
            or marker.get('leaderIndices') != leaders or marker.get('lastIndices') != last
            or marker.get('leaderIds') != [ids[i] for i in leaders]
            or marker.get('lastIds') != [ids[i] for i in last]
            or raw.get('collective_ranking') != order):
        return None
    solution = raw.get('solution')
    expected = data['members'] or []
    if not isinstance(solution, list) or len(solution) != len(expected):
        return None
    for row, i in zip(solution, expected):
        if (not isinstance(row, list) or len(row) != 2 or type(row[0]) not in (int, float) or row[0] != i + 1
                or type(row[1]) not in (int, float) or not math.isfinite(row[1])
                or abs(row[1] - float(data['q'][i])) > 1e-10):
            return None
    return data
