"""Independent 2004 reference checks, including reordered criteria and options."""
from fractions import Fraction as F
from itertools import permutations

import pytest

from models.vikor.numeric_contract import numeric_vikor
from test_vikor_reference import reference


def ordered(flow):
    return [v for _, v in sorted(flow)]


def test_primary_reference_across_permutations_and_strategy():
    matrix = [[-2, 8, 3], [4, -1, 1], [1, 2, 9], [0, 5, 5]]
    weights, directions = [F(1, 2), F(3, 10), F(1, 5)], ['max', 'min', 'max']
    checked = 0
    for rows in permutations(range(4)):
        for cols in permutations(range(3)):
            x = [[matrix[i][j] for j in cols] for i in rows]
            w, d = [weights[j] for j in cols], [directions[j] for j in cols]
            for v in (F(0), F(1, 2), F(1)):
                expected = reference(x, w, d, v)
                assert expected['status'] == 'ok'
                actual = numeric_vikor(x, [float(a) for a in w], d, float(v))
                for field, key in [('flow_s', 's'), ('flow_r', 'r'), ('flow_q', 'q')]:
                    assert ordered(actual[field]) == pytest.approx([float(t) for t in expected[key]])
                assert actual['collective_scores'] == pytest.approx([1 - float(q) for q in expected['q']])
                q = expected['q']
                assert actual['vikorRanking']['ranks'] == [1 + sum(other < value for other in q) for value in q]
                c1, c2, members = expected['compromise']
                order = expected['order']
                ambiguous_second = c1 and not c2 and len(order) > 2 and q[order[1]] == q[order[2]]
                assert {int(i) - 1 for i, _ in actual['solution']} == (set() if ambiguous_second else members)
                checked += 1
    assert checked == 432


@pytest.mark.parametrize('matrix,weights,directions,v,expected_s,expected_r,expected_q', [
    ([[1, 1], [0, 2], [2, 0]], [.5, .5], ['max', 'max'], .5,
     [.5, .5, .5], [.25, .5, .5], [0, .5, .5]),
    ([[1, 1], [1, 2], [1, 3]], [.5, .5], ['min', 'max'], 1,
     [.5, .25, 0], [.5, .25, 0], [1, .5, 0]),
    ([[1], [1]], [1], ['max'], .5, [0, 0], [0, 0], [0, 0]),
])
def test_documented_dss_flat_extension(matrix, weights, directions, v, expected_s, expected_r, expected_q):
    result = numeric_vikor(matrix, weights, directions, v)
    assert ordered(result['flow_s']) == pytest.approx(expected_s)
    assert ordered(result['flow_r']) == pytest.approx(expected_r)
    assert ordered(result['flow_q']) == pytest.approx(expected_q)
    assert result['solution'] == []


def test_zero_weight_constant_does_not_disable_compromise():
    result = numeric_vikor([[0, 3], [0, 2], [0, 1]], [0, 1], ['min', 'max'], .5)
    assert ordered(result['flow_q']) == [0, .5, 1]
    assert result['solution'] == [[1, 0]]


def test_exact_acceptance_boundary_and_near_tie_remain_distinct():
    result = numeric_vikor([[1], [.5], [0]], [1], ['max'], .5)
    assert result['solution'] == [[1, 0]]
    near = numeric_vikor([[1, 1], [1, 0], [0, 0]], [1, 1e-18], ['max', 'max'], .5)
    assert near['vikorRanking']['ranks'] == [1, 2, 3]
    assert near['collective_scores'][0] == near['collective_scores'][1]
