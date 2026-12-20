"""New executions follow the independent 2004 reference."""
from fractions import Fraction as F
import random

import numpy as np
import pytest
from pyDecision.algorithm import vikor_method

from models.vikor.numeric_contract import VikorUndefinedError, _compromise, numeric_vikor
from test_vikor_reference import compromise, reference


def by_id(flow):
    return [value for _, value in sorted(flow)]


def test_published_example_corrects_only_the_new_compromise():
    result = numeric_vikor([[1, 3000], [2, 3750], [5, 4500]], [.5, .5], ['min', 'max'])
    assert by_id(result['flow_s']) == [.5, .375, .5]
    assert by_id(result['flow_r']) == [.5, .25, .5]
    assert by_id(result['flow_q']) == [1, 0, 1]
    assert result['collective_scores'] == [0, 1, 0]
    assert result['solution'] == [[2, 0]]


def test_conditions_and_exact_threshold():
    s, r = [F(0), F(1), F(2)], [F(2), F(1), F(0)]
    assert _compromise(s, r, [F(0), F(1, 2), F(1)]) == [0]
    assert _compromise(s, r, [F(1, 2), F(0), F(1)]) == [1, 0]
    assert _compromise(s, r, [F(0), F(49, 100), F(1)]) == [0, 1]
    assert _compromise(s, r, [F(49, 100), F(0), F(1)]) == [1, 0]
    assert _compromise(s, r, [F(0), F(51, 100), F(1)]) == [0]
    assert _compromise([1, 0, 2, 3], [1, 2, 0, 3], [F(0), F(2, 5), F(2, 5), F(1)]) is None


@pytest.mark.parametrize('v', [0, .25, .5, .75, 1])
def test_valid_flows_match_reference_and_previous_provider(v):
    matrix = [[10, 10, 10], [4, 2, 4], [0, 0, 0]]
    weights, directions = [.325, .35, .325], ['max', 'min', 'max']
    expected = reference(matrix, weights, directions, v)
    actual = numeric_vikor(matrix, weights, directions, v)
    previous = vikor_method(np.array(matrix, dtype=float), np.array(weights), np.array(directions),
                            strategy_coefficient=v, graph=False, verbose=False)
    for key, old, target in zip(('flow_s', 'flow_r', 'flow_q'), previous[:3], ('s', 'r', 'q')):
        assert by_id(actual[key]) == pytest.approx([float(x) for x in expected[target]])
        assert by_id(actual[key]) == pytest.approx(by_id(old.tolist()))
    assert {int(row[0]) - 1 for row in actual['solution']} == set(expected['compromise'][2])


def test_seeded_matrices_and_permutations_against_independent_reference():
    rng = random.Random(8304)
    checked = 0
    for _ in range(100):
        matrix = [[rng.randrange(11) for _ in range(3)] for _ in range(4)]
        expected = reference(matrix, [.5, .3, .2], ['max', 'min', 'max'])
        if expected['status'] != 'ok':
            continue
        try:
            actual = numeric_vikor(matrix, [.5, .3, .2], ['max', 'min', 'max'])
        except VikorUndefinedError:
            continue  # An unresolved second-place tie is deliberately rejected.
        checked += 1
        for key, target in (('flow_s', 's'), ('flow_r', 'r'), ('flow_q', 'q')):
            assert by_id(actual[key]) == pytest.approx([float(x) for x in expected[target]])
        assert {int(row[0]) - 1 for row in actual['solution']} == set(expected['compromise'][2])
        permutation = [2, 0, 3, 1]
        reordered = numeric_vikor([matrix[i] for i in permutation], [.5, .3, .2], ['max', 'min', 'max'])
        assert [by_id(reordered['flow_q'])[permutation.index(i)] for i in range(4)] == pytest.approx(by_id(actual['flow_q']))
        assert {permutation[int(row[0]) - 1] for row in reordered['solution']} == {int(row[0]) - 1 for row in actual['solution']}
    assert checked >= 80


@pytest.mark.parametrize('matrix,weights,directions,v,reason', [
    ([[1]], [1], ['max'], .5, 'two alternatives'),
])
def test_undefined_or_unrepresentable_cases_require_policy(matrix, weights, directions, v, reason):
    with pytest.raises(VikorUndefinedError, match=reason):
        numeric_vikor(matrix, weights, directions, v)


def extension_reference(matrix, weights, directions, v):
    # Independent DSS policy, applied to the rational inputs.
    x = [[F(str(z)) for z in row] for row in matrix]
    w = [F(str(z)) for z in weights]
    v = F(str(v))
    losses = []
    for row in x:
        terms = []
        for j, value in enumerate(row):
            column = [a[j] for a in x]
            lo, hi = min(column), max(column)
            if lo == hi:
                terms.append(F(0))
            else:
                fraction = (hi - value) / (hi - lo) if directions[j] == 'max' else (value - lo) / (hi - lo)
                terms.append(w[j] * fraction)
        losses.append(terms)
    s, r = [sum(a) for a in losses], [max(a) for a in losses]
    def normalized(values, i):
        return (values[i] - min(values)) / (max(values) - min(values)) if max(values) != min(values) else F(0)
    q = [v * normalized(s, i) + (1 - v) * normalized(r, i) for i in range(len(x))]
    return s, r, q


@pytest.mark.parametrize('matrix,weights,directions,values', [
    ([[1, 1], [0, 2], [2, 0]], [.5, .5], ['max', 'max'], [0, .25, .5]),
    ([[1, 0, 0], [0, 1, 1], [0, 0, 1]], [1/3] * 3, ['max'] * 3, [.5, .75, 1]),
    ([[1, 0], [1, 1]], [.5, .5], ['max', 'max'], [0, .5, 1]),
])
def test_dss_flat_terms_keep_weights_and_v_without_normative_set(matrix, weights, directions, values):
    for v in values:
        expected = extension_reference(matrix, weights, directions, v)
        actual = numeric_vikor(matrix, weights, directions, v)
        for key, values_expected in zip(('flow_s', 'flow_r', 'flow_q'), expected):
            assert by_id(actual[key]) == pytest.approx([float(x) for x in values_expected])
        assert actual['weights_used'] == weights and actual['v'] == v
        s, r, q = expected
        constant = any(len({row[j] for row in matrix}) == 1 and weights[j] > 0 for j in range(len(weights)))
        flat_active = constant or (v > 0 and max(s) == min(s)) or (v < 1 and max(r) == min(r))
        if flat_active:
            assert actual['solution'] == []
        else:
            assert {int(row[0]) - 1 for row in actual['solution']} == set(compromise(s, r, q)[2])
        order = list(reversed(range(len(matrix))))
        reordered = numeric_vikor([matrix[i] for i in order], weights, directions, v)
        assert [by_id(reordered['flow_q'])[order.index(i)] for i in range(len(order))] == pytest.approx([float(x) for x in expected[2]])


def test_zero_weight_constant_does_not_change_the_normative_set():
    result = numeric_vikor([[1, 0], [1, 1]], [0, 1], ['max', 'max'])
    assert result['solution'] == [[2, 0]]


@pytest.mark.parametrize('matrix,weights,directions,v', [
    ([[0], [float('nan')]], [1], ['max'], .5), ([[0], [1]], [-1], ['max'], .5),
    ([[0], [1]], [1], ['other'], .5), ([[0], [1]], [1], ['max'], 1.1),
    ([[0], []], [1], ['max'], .5), ([[0], [1]], [0], ['max'], .5),
])
def test_invalid_inputs(matrix, weights, directions, v):
    with pytest.raises(ValueError):
        numeric_vikor(matrix, weights, directions, v)


def test_adapter_preserves_raw_contract_and_expert_average(monkeypatch):
    from models.vikor import run
    monkeypatch.setattr(run, 'get_plots_graphics_from_matrices', lambda *args, **kwargs: {})
    result = run.run_vikor({'one': [[1, 3], [2, 4], [5, 6]], 'two': [[1, 3], [2, 4], [5, 6]]},
                           [.5, .5], ['min', 'max'])
    assert set(result) == {'collective_matrix', 'matrix_used', 'collective_scores', 'collective_ranking',
                           'flow_s', 'flow_r', 'flow_q', 'solution', 'v', 'weights_used', 'plots_graphic', 'vikorRanking'}
    assert result['collective_matrix'] == result['matrix_used'] == [[1, 3], [2, 4], [5, 6]]


def test_coincident_expert_projection_uses_zero_distances(monkeypatch):
    from models.vikor import run
    monkeypatch.setattr(run, 'get_plots_graphics_from_matrices',
                        lambda *args, **kwargs: pytest.fail('zero-distance MDS is unnecessary'))
    result = run.run_vikor({'one': [[0], [1]], 'two': [[0], [1]]}, [1], ['max'])
    assert result['plots_graphic'] == {'expert_points': [[0.0, 0.0], [0.0, 0.0]], 'collective_point': [0.0, 0.0]}


def test_two_alternatives_one_criterion_and_tied_leaders():
    result = numeric_vikor([[0], [1]], [1], ['max'])
    assert result['collective_scores'] == [0, 1]
    assert result['solution'] == [[2, 0]]
    assert _compromise([0, 0, 1], [1, 0, 0], [F(0), F(0), F(1)]) == [0, 1]


@pytest.mark.parametrize('matrix,weights,v,ranks,status,leaders,last', [
    ([[1, 1], [0, 2], [2, 0]], [.5, .5], 1, [1, 1, 1], 'no-discrimination', [], []),
    ([[1, 0, 0], [0, 1, 1], [0, 0, 1]], [1/3] * 3, 0, [1, 1, 1], 'no-discrimination', [], []),
    ([[1, 1], [1, 1]], [.5, .5], .5, [1, 1], 'no-discrimination', [], []),
    ([[10, 0], [0, 10], [0, 0]], [.5, .5], .5, [1, 1, 3], 'shared-lead', [0, 1], [2]),
    ([[10], [5], [0], [0]], [1], .5, [1, 2, 3, 3], 'ranked', [0], [2, 3]),
    ([[10], [10], [5], [0], [0]], [1], .5, [1, 1, 3, 4, 4], 'shared-lead', [0, 1], [3, 4]),
])
def test_versioned_tie_groups_and_permutations(matrix, weights, v, ranks, status, leaders, last):
    directions = ['max'] * len(weights)
    actual = numeric_vikor(matrix, weights, directions, v)
    evidence = actual['vikorRanking']
    assert evidence == {'version': 1, 'status': status, 'ranks': ranks,
                        'leaderIndices': leaders, 'lastIndices': last}
    if status == 'no-discrimination' or any(len(set(col)) == 1 for col in zip(*matrix)):
        assert actual['solution'] == []
    permutation = list(reversed(range(len(matrix))))
    other = numeric_vikor([matrix[i] for i in permutation], weights, directions, v)['vikorRanking']
    assert [other['ranks'][permutation.index(i)] for i in range(len(matrix))] == ranks
    assert {permutation[i] for i in other['leaderIndices']} == set(leaders)
    assert {permutation[i] for i in other['lastIndices']} == set(last)


def test_near_ties_use_exact_q_before_display_rounding():
    result = numeric_vikor([[1], [0.9999999999999], [0]], [1], ['max'])
    assert result['vikorRanking']['ranks'] == [1, 2, 3]
    assert result['vikorRanking']['leaderIndices'] == [0]
    collapsed = numeric_vikor([[1, 1], [1, 0], [0, 0]], [1, 1e-18], ['max', 'max'])
    assert collapsed['collective_scores'][0] == collapsed['collective_scores'][1]
    assert collapsed['vikorRanking']['ranks'] == [1, 2, 3]


def test_equal_q_can_result_from_opposing_nonflat_terms():
    result = numeric_vikor([[0, 1, 1], [1, 0, 0]], [.4, .3, .3], ['max'] * 3, .5)
    assert by_id(result['flow_s']) == [.4, .6]
    assert by_id(result['flow_r']) == [.4, .3]
    assert by_id(result['flow_q']) == [.5, .5]
    assert result['vikorRanking']['status'] == 'no-discrimination'
    assert result['solution'] == []
