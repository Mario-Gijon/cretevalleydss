"""Independent, rational VIKOR reference for Opricovic and Tzeng (2004).

The reference is deliberately confined to tests. It never replaces pyDecision.
Undefined normalizations are reported without choosing a degenerate-case policy.
"""
from fractions import Fraction as F
import importlib.metadata
import math
import warnings

import numpy as np
import pytest
from pyDecision.algorithm import vikor_method


def number(value):
    if isinstance(value, bool) or not isinstance(value, (int, float, F)) or not math.isfinite(value):
        raise ValueError("finite numeric input required")
    return F(str(value)) if not isinstance(value, F) else value


def compromise(s, r, q):
    """Return the 2004 conditions and set, preserving ties by index."""
    if len(q) < 2 or len(s) != len(q) or len(r) != len(q):
        return None
    order = sorted(range(len(q)), key=lambda i: q[i])
    first, second = order[:2]
    threshold = F(1, len(q) - 1)
    c1 = q[second] - q[first] >= threshold
    c2 = s[first] == min(s) or r[first] == min(r)
    if c1 and c2:
        members = [first]
    elif c1:
        members = [first, second]
    else:
        members = [i for i in order if q[i] - q[first] < threshold]
    return c1, c2, frozenset(members)


def reference(matrix, weights, directions, v=F(1, 2)):
    if not matrix or not weights or len(weights) != len(directions):
        raise ValueError("nonempty matrix and matching criteria required")
    if any(len(row) != len(weights) for row in matrix) or any(d not in ('max', 'min') for d in directions):
        raise ValueError("invalid matrix or directions")
    x = [[number(value) for value in row] for row in matrix]
    w = [number(value) for value in weights]
    v = number(v)
    if any(value < 0 for value in w) or sum(w) != 1 or not 0 <= v <= 1:
        raise ValueError("invalid weights or v")
    columns = list(zip(*x))
    spans = [max(col) - min(col) for col in columns]
    if any(span == 0 for span in spans):
        return {"status": "constant_criterion", "q": None, "compromise": None}
    losses = [[w[j] * ((max(columns[j]) - row[j]) if d == 'max' else (row[j] - min(columns[j]))) / spans[j]
               for j, d in enumerate(directions)] for row in x]
    s = [sum(row) for row in losses]
    r = [max(row) for row in losses]
    ds, dr = max(s) - min(s), max(r) - min(r)
    if len(x) < 2 or ds == 0 or dr == 0:
        return {"status": "undefined_range", "s": s, "r": r, "q": None, "compromise": None}
    q = [v * (si - min(s)) / ds + (1 - v) * (ri - min(r)) / dr for si, ri in zip(s, r)]
    return {"status": "ok", "s": s, "r": r, "q": q,
            "order": sorted(range(len(q)), key=lambda i: q[i]), "compromise": compromise(s, r, q)}


def test_published_example_and_provider_evidence():
    # Tables 1 and 3, DOI 10.1016/S0377-2217(03)00020-1.
    matrix = [[1, 3000], [2, 3750], [5, 4500]]
    expected = reference(matrix, [.5, .5], ['min', 'max'])
    assert expected['s'] == [F(1, 2), F(3, 8), F(1, 2)]
    assert expected['r'] == [F(1, 2), F(1, 4), F(1, 2)]
    assert expected['q'] == [1, 0, 1]
    assert expected['compromise'] == (True, True, frozenset({1}))
    with warnings.catch_warnings():
        warnings.simplefilter('ignore', RuntimeWarning)
        s, r, q, solution = vikor_method(np.array(matrix, dtype=float), np.array([.5, .5]),
                                          np.array(['min', 'max']), graph=False, verbose=False)
    for actual, values in ((s, expected['s']), (r, expected['r']), (q, expected['q'])):
        by_id = {int(i) - 1: value for i, value in actual}
        assert [by_id[i] for i in range(3)] == pytest.approx([float(v) for v in values])
    assert int(q[0, 0]) == 2  # Official 1-Q scores are a separate representation.
    assert [1 - float(value) for value in expected['q']] == [0, 1, 0]
    if importlib.metadata.version('pydecision') in {'4.9.4', '5.1.8'}:
        assert set(int(row[0]) - 1 for row in solution) == {0, 1, 2}
        assert set(int(row[0]) - 1 for row in solution) != expected['compromise'][2]


def test_manual_benefit_cost_and_endpoints():
    x = [[10, 10, 10], [4, 2, 4], [0, 0, 0]]
    a = reference(x, [.325, .35, .325], ['max', 'min', 'max'], 0)
    b = reference(x, [.325, .35, .325], ['max', 'min', 'max'], 1)
    assert a['s'] == [F(7, 20), F(23, 50), F(13, 20)]
    assert a['r'] == [F(7, 20), F(39, 200), F(13, 40)]
    assert a['q'] == [1, 0, F(26, 31)]
    assert b['q'] == [0, F(11, 30), 1]


def test_all_condition_branches_and_boundary():
    # Synthetic condition checks isolate the two acceptance conditions.
    s, r = [F(0), F(1), F(2)], [F(2), F(1), F(0)]
    assert compromise(s, r, [F(0), F(1, 2), F(1)]) == (True, True, frozenset({0}))
    assert compromise(s, r, [F(1, 2), F(1), F(0)]) == (True, True, frozenset({2}))
    assert compromise(s, r, [F(1, 2), F(0), F(1)]) == (True, False, frozenset({1, 0}))
    assert compromise(s, r, [F(0), F(49, 100), F(1)]) == (False, True, frozenset({0, 1}))
    assert compromise(s, r, [F(49, 100), F(0), F(1)]) == (False, False, frozenset({0, 1}))
    assert compromise(s, r, [F(0), F(51, 100), F(1)])[0] is True
    assert compromise(s, r, [F(0), F(1, 2), F(1)])[2] == {0}


def test_ties_permutation_and_two_alternatives():
    x = [[1, 3], [1, 3], [3, 1], [4, 0]]
    original = reference(x, [.5, .5], ['max', 'min'])
    perm = [2, 0, 3, 1]
    reordered = reference([x[i] for i in perm], [.5, .5], ['max', 'min'])
    assert [reordered['q'][perm.index(i)] for i in range(4)] == original['q']
    assert {perm[i] for i in reordered['compromise'][2]} == set(original['compromise'][2])
    assert reference([[0], [1]], [1], ['max'])['compromise'] == (True, True, frozenset({1}))


@pytest.mark.parametrize('matrix,weights,directions,status', [
    ([[1]], [1], ['max'], 'constant_criterion'),
    ([[1, 0], [1, 2]], [.5, .5], ['max', 'max'], 'constant_criterion'),
    ([[1, 1], [0, 2], [2, 0]], [.5, .5], ['max', 'max'], 'undefined_range'),
    ([[1, 0, 0], [0, 1, 1], [0, 0, 1]], [F(1, 3)] * 3, ['max'] * 3, 'undefined_range'),
])
def test_undefined_cases_are_not_recommendations(matrix, weights, directions, status):
    result = reference(matrix, weights, directions)
    assert result['status'] == status and result['q'] is None and result['compromise'] is None


@pytest.mark.parametrize('matrix,weights,directions,v', [
    ([], [1], ['max'], .5), ([[1], [None]], [1], ['max'], .5),
    ([[1], [float('nan')]], [1], ['max'], .5), ([[1], [float('inf')]], [1], ['max'], .5),
    ([[1], []], [1], ['max'], .5), ([[1], [2]], [1], ['unknown'], .5),
    ([[1], [2]], [1], ['max'], 1.1),
])
def test_invalid_inputs(matrix, weights, directions, v):
    with pytest.raises(ValueError):
        reference(matrix, weights, directions, v)


@pytest.mark.parametrize('matrix,weights', [
    ([[1, 1], [0, 2], [2, 0]], [.5, .5]),
    ([[1, 0, 0], [0, 1, 1], [0, 0, 1]], [1/3, 1/3, 1/3]),
])
def test_provider_undefined_ranges_are_not_certified(matrix, weights):
    with np.errstate(divide='ignore', invalid='ignore'):
        _, _, q, _ = vikor_method(np.array(matrix, dtype=float), np.array(weights),
                                  np.array(['max'] * len(weights)), graph=False, verbose=False)
    assert not np.isfinite(q[:, 1]).all()
