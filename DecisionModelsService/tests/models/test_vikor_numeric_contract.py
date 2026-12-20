"""New executions follow the independent 2004 reference."""
from fractions import Fraction as F
import random

import numpy as np
import pytest
from pyDecision.algorithm import vikor_method

from models.vikor.numeric_contract import VikorUndefinedError, _compromise, numeric_vikor
from test_vikor_reference import reference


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
    with pytest.raises(VikorUndefinedError, match='second-place'):
        _compromise([1, 0, 2, 3], [1, 2, 0, 3], [F(0), F(2, 5), F(2, 5), F(1)])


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


@pytest.mark.parametrize('matrix,weights,directions,reason', [
    ([[1]], [1], ['max'], 'two alternatives'),
    ([[1, 1], [1, 2]], [.5, .5], ['max', 'max'], 'constant criteria'),
    ([[1, 1], [0, 2], [2, 0]], [.5, .5], ['max', 'max'], 'zero S or R'),
    ([[1, 0, 0], [0, 1, 1], [0, 0, 1]], [1/3] * 3, ['max'] * 3, 'zero S or R'),
])
def test_undefined_cases_require_policy(matrix, weights, directions, reason):
    with pytest.raises(VikorUndefinedError, match=reason):
        numeric_vikor(matrix, weights, directions)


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
                           'flow_s', 'flow_r', 'flow_q', 'solution', 'v', 'weights_used', 'plots_graphic'}
    assert result['collective_matrix'] == result['matrix_used'] == [[1, 3], [2, 4], [5, 6]]


def test_two_alternatives_one_criterion_and_tied_leaders():
    result = numeric_vikor([[0], [1]], [1], ['max'])
    assert result['collective_scores'] == [0, 1]
    assert result['solution'] == [[2, 0]]
    assert _compromise([0, 0, 1], [1, 0, 0], [F(0), F(0), F(1)]) == [0, 1]
