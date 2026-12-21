"""VIKOR 2004 for new executions. Undefined cases require a policy decision.

Use decimal representations of the supplied finite numbers for exact comparisons
at the acceptance threshold. The public output remains ordinary JSON numbers.
"""
from fractions import Fraction
import math
from numbers import Real
from typing import NamedTuple


class VikorUndefinedError(ValueError):
    """The reference does not define a unique result for these inputs."""


def _number(value, field):
    if isinstance(value, bool) or not isinstance(value, Real) or not math.isfinite(value):
        raise ValueError(f'{field} must be a finite number')
    return Fraction(str(value))


def _flow(values):
    return [[float(i + 1), float(values[i])] for i in sorted(range(len(values)), key=values.__getitem__)]


def _compromise(s, r, q):
    order = sorted(range(len(q)), key=q.__getitem__)
    first, second = order[:2]
    threshold = Fraction(1, len(q) - 1)
    advantage = q[second] - q[first] >= threshold
    stability = s[first] == min(s) or r[first] == min(r)
    if not advantage:
        return [i for i in order if q[i] - q[first] < threshold]
    if stability:
        return [first]
    if len(order) > 2 and q[second] == q[order[2]]:
        return None  # The 2004 rule would require an arbitrary second choice.
    return [first, second]


class PreparedVikor(NamedTuple):
    s: tuple
    r: tuple
    ds: Fraction
    dr: Fraction
    flat_criterion: bool
    weights: tuple


def prepare_vikor(matrix, weights, directions):
    """Calculate S and R for one fixed matrix, direction set and weight vector."""
    if not isinstance(matrix, (list, tuple)) or not isinstance(weights, (list, tuple)):
        raise ValueError('VIKOR requires a matrix and weights')
    if len(matrix) < 2:
        raise VikorUndefinedError('VIKOR requires at least two alternatives')
    if not weights or not isinstance(directions, (list, tuple)) or len(directions) != len(weights):
        raise ValueError('VIKOR requires matching weights and directions')
    if any(d not in ('max', 'min') for d in directions):
        raise ValueError('VIKOR directions must be max or min')
    if any(not isinstance(row, (list, tuple)) or len(row) != len(weights) for row in matrix):
        raise ValueError('VIKOR matrix must be rectangular and match the weights')
    x = [[_number(value, 'matrix value') for value in row] for row in matrix]
    w = [_number(value, 'weight') for value in weights]
    if any(value < 0 for value in w) or not any(w):
        raise ValueError('VIKOR requires nonnegative weights')
    columns = list(zip(*x))
    bounds = [(min(col), max(col)) for col in columns]
    flat_criterion = any(low == high and weight > 0 for (low, high), weight in zip(bounds, w))
    losses = [[(weight * ((high - value) if direction == 'max' else (value - low)) / (high - low)
                if high != low else Fraction(0))
               for value, weight, direction, (low, high) in zip(row, w, directions, bounds)] for row in x]
    s = [sum(row) for row in losses]
    r = [max(row) for row in losses]
    return PreparedVikor(tuple(s), tuple(r), max(s) - min(s), max(r) - min(r), flat_criterion, tuple(w))


def evaluate_vikor(prepared, v):
    """Evaluate Q and the compromise set for a balance and fixed S/R."""
    strategy = _number(v, 'v')
    if not 0 <= strategy <= 1:
        raise ValueError('VIKOR requires v between 0 and 1')
    s, r, ds, dr, flat_criterion, w = prepared
    flat_active = flat_criterion or (strategy > 0 and not ds) or (strategy < 1 and not dr)
    s_min, r_min = min(s), min(r)
    q = [(strategy * (si - s_min) / ds if ds and strategy else Fraction(0))
         + ((1 - strategy) * (ri - r_min) / dr if dr and strategy < 1 else Fraction(0))
         for si, ri in zip(s, r)]
    order = sorted(range(len(q)), key=q.__getitem__)
    scores = [1.0 - float(value) for value in q]
    # Group exact rational Q values before conversion to JSON. A nearby
    # value can display identically while remaining mathematically distinct.
    ranks = [0] * len(q)
    for position, i in enumerate(order, 1):
        ranks[i] = ranks[order[position - 2]] if position > 1 and q[i] == q[order[position - 2]] else position
    leaders = [i for i in order if ranks[i] == 1]
    last = [i for i in order if q[i] == q[order[-1]]]
    status = 'no-discrimination' if len(leaders) == len(q) else 'shared-lead' if len(leaders) > 1 else 'ranked'
    members = None if flat_active or status == 'no-discrimination' else _compromise(s, r, q)
    return {'flow_s': _flow(s), 'flow_r': _flow(r), 'flow_q': _flow(q),
            'solution': [[float(i + 1), float(q[i])] for i in (members or [])],
            'collective_ranking': order, 'collective_scores': scores,
            'v': float(strategy), 'weights_used': [float(value) for value in w],
            'vikorRanking': {'version': 1, 'status': status, 'ranks': ranks,
                             'leaderIndices': [] if status == 'no-discrimination' else leaders,
                             'lastIndices': [] if status == 'no-discrimination' else last}}


def numeric_vikor(matrix, weights, directions, v=0.5):
    """Compute S, R, Q and the 2004 compromise set in input order.

    The DSS extension gives flat terms zero contribution without redistributing
    weights or v. An empty solution marks an uncertified set. Versioned ranking
    evidence distinguishes shared leaders from a non-discriminating result.
    """
    return evaluate_vikor(prepare_vikor(matrix, weights, directions), v)
