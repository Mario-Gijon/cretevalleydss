from copy import deepcopy
from fractions import Fraction as F
from itertools import permutations
import importlib

import numpy as np
import pytest
from pyDecision.algorithm import edas_method

from models.edas.numeric_contract import EdasDomainError, numeric_edas
from models.edas.input import numeric_value
from models.edas.run import calculate_evidence
from models.edas.executor import execute_edas
from models.edas.analysis import analyze_issue
from models.edas.sensitivity import weight_samples
from models.edas.examples import EDAS_REQUEST_EXAMPLES
from schemas.model_requests import GenericModelExecutionRequest


def oracle(matrix, weights, directions):
    # Independent signed-distance formulation in exact arithmetic.
    x = [[F(str(v)) for v in row] for row in matrix]
    w = [F(str(v)) for v in weights]
    means = [sum(col) / len(col) for col in zip(*x)]
    distances = [[(row[j] / means[j] - 1) * (1 if d == 'max' else -1)
                   if w[j] and len({r[j] for r in x}) > 1 else F(0)
                  for j, d in enumerate(directions)] for row in x]
    p = [sum(w[j] * max(F(0), v) for j, v in enumerate(row)) for row in distances]
    n = [sum(w[j] * max(F(0), -v) for j, v in enumerate(row)) for row in distances]
    scores = [(a / max(p) + 1 - b / max(n)) / 2 for a, b in zip(p, n)] if max(p) else [F(1, 2)] * len(x)
    return scores, [1 + sum(y > v for y in scores) for v in scores]


@pytest.mark.parametrize('matrix,weights,directions', [
    ([[8, 5], [6, 4], [4, 6]], [.6, .4], ['max', 'min']),
    ([[7, 5], [7, 6], [3, 7]], [.5, .5], ['max', 'min']),
    ([[9, 2], [5, 5], [1, 8]], [.5, .5], ['max', 'max']),
    ([[0, -9], [0, -6], [0, -3]], [1, 0], ['max', 'min']),
    ([[4], [4], [4]], [1], ['max']),
    ([[2], [4], [8]], [1], ['min']),
    ([[4, 0]], [.5, .5], ['max', 'min']),
])
def test_exact_oracle_and_permutations(matrix, weights, directions):
    scores, ranks = oracle(matrix, weights, directions)
    ids = [str(i) for i in range(len(matrix))]
    for perm in permutations(range(len(matrix))):
        result = numeric_edas([matrix[i] for i in perm], weights, directions, [ids[i] for i in perm])
        assert [F(v) for v in result['exactScores']] == [scores[i] for i in perm]
        assert result['ranks'] == [ranks[i] for i in perm]
        assert result['order'] == sorted(range(len(perm)), key=lambda k: (-scores[perm[k]], ids[perm[k]]))


def test_published_regular_provider_and_known_values():
    matrix = [[8, 5], [6, 4], [4, 6]]
    result = numeric_edas(matrix, [.6, .4], ['max', 'min'])
    assert [F(x) for x in result['exactScores']] == [F(1), F(7, 10), F(0)]
    provider = edas_method(np.array(matrix, dtype=float), ['max', 'min'], [.6, .4], graph=False, verbose=False)
    assert provider == pytest.approx(result['scores'])


def test_published_table_7_set_1():
    matrix = [[23,264,2.37,.05,167,8900,8.71], [20,220,2.2,.04,171,9100,8.23],
              [17,231,1.98,.15,192,10800,9.91], [12,210,1.73,.2,195,12300,10.21],
              [15,243,2,.14,187,12600,9.34], [14,222,1.89,.13,180,13200,9.22],
              [21,262,2.43,.06,160,10300,8.93], [20,256,2.6,.07,163,11400,8.44],
              [19,266,2.1,.06,157,11200,9.04], [8,218,1.94,.11,190,13400,10.11]]
    weights = [.250,.214,.179,.143,.107,.071,.036]
    directions = ['max'] * 3 + ['min'] * 4
    expected, ranks = oracle(matrix, weights, directions)
    result = numeric_edas(matrix, weights, directions)
    assert result['ranks'] == ranks == [1,4,6,10,7,8,2,3,5,9]
    assert list(map(F, result['exactScores'])) == expected


@pytest.mark.parametrize('matrix', [[[-1],[0],[1]], [[-9],[-6],[-3]]])
def test_nonpositive_informative_mean_rejected_and_provider_nonfinite(matrix):
    with pytest.raises(EdasDomainError, match='strictly positive average'):
        numeric_edas(matrix, [1], ['max'])
    with np.errstate(all='ignore'):
        values = edas_method(np.array(matrix, dtype=float), ['max'], [1], graph=False, verbose=False)
    assert not np.all(np.isfinite(values))


def test_flat_is_neutral_without_normalized_components_and_constants_do_not_intervene():
    with np.errstate(all='ignore'):
        values = edas_method(np.array([[4., 4.], [4., 4.]]), ['max', 'min'], [.5,.5], graph=False, verbose=False)
    assert not np.all(np.isfinite(values))
    result = numeric_edas([[-2, 0], [-2, 0]], [.5,.5], ['max','min'])
    assert result['scores'] == [.5, .5] and result['ranks'] == [1,1]
    assert result['nsp'] is None and result['nsn'] is None and result['leaderIndices'] == []
    assert result['criterionStates'] == ['constant', 'constant']
    assert numeric_edas([[-1, 2], [1, 4]], [0, 1], ['max','max'])['criterionStates'] == ['inactive','active']


@pytest.mark.parametrize('weights', [[0], [-1], [float('nan')], [2]])
def test_invalid_weights(weights):
    with pytest.raises(ValueError):
        numeric_edas([[1],[2]], weights, ['max'])


def test_discrete_tolerance_quantizes_to_exact_domain():
    c = {'expressionDomain': {'typeKey': 'numericDiscrete', 'definition': {'min': 0, 'max': 1, 'step': .1}}}
    assert numeric_value(.30000000000000004, c, 'rating') == F(3,10)
    with pytest.raises(ValueError, match='step'):
        numeric_value(.30001, c, 'rating')
    with pytest.raises(ValueError, match='outside'):
        numeric_value(1.1, c, 'rating')


def request():
    return deepcopy(EDAS_REQUEST_EXAMPLES['basic_numeric_matrix']['value'])


def execute(req):
    result = execute_edas(GenericModelExecutionRequest.model_validate(req))
    assert isinstance(result, dict) and result['success'], result
    return result['data']


def report(req, data):
    return analyze_issue({'rounds': [{'phase': 0, 'execution': {'attemptId': 'a', 'input': req,
        'result': {'standardResult': data, 'rawOutput': data['rawOutput']}}}]})


def test_execution_analysis_and_tamper_are_distinct():
    req = request()
    req['context']['alternatives'][0]['name'] = 'A <script> **bad**'
    data = execute(req)
    analysis = report(req, data)
    assert analysis['facts']['available'] and len(analysis['facts']['keyFindings']) == 3
    assert len(analysis['visualizations']) == 2
    assert '<script>' not in analysis['interpretation'] or r'\<script\>' in analysis['interpretation']
    data['rawOutput']['edasRanking']['exactScores'][0] = '1/3'
    assert not report(req, data)['facts']['available']


def test_shared_ties_and_ids_and_sensitivity_invalid_samples():
    req = request()
    for e in req['evaluations']:
        for row in e['payload'].values():
            row.update({'crit-quality': 0, 'crit-cost': 2, 'crit-delivery': 4})
    data = execute(req)
    assert [r['rank'] for r in data['rankedAlternatives']] == [1,1,1]
    assert report(req, data)['visualizations'] == []
    req = request()
    req['context']['alternatives'][1]['id'] = req['context']['alternatives'][0]['id']
    assert not isinstance(execute_edas(GenericModelExecutionRequest.model_validate(req)), dict)
    e = calculate_evidence([[F(-1), F(2)], [F(1), F(4)]], [F(0), F(1)], ['max','min'], ['A','B'], ['x','y'])['edasRanking']
    samples = weight_samples({'evidence': e, 'criterionId': 'x'})['samples']
    assert samples[0]['status'] == 'valid' and all(s['status'] == 'undefined' for s in samples[1:])
    assert all(s['scores'] is None for s in samples[1:])
    altered = deepcopy(e)
    altered['exactScores'][0] = '1/7'
    with pytest.raises(ValueError, match='does not match'):
        weight_samples({'evidence': altered, 'criterionId': 'x'})


def test_v2_mixed_objectives_single_alternative_and_duplicate_experts():
    req = {'context': {'issue': {'inputContractVersion': 2},
        'alternatives': [{'id': 'a', 'name': 'A'}, {'id': 'b', 'name': 'B'}],
        'criteria': [
            {'id': 'x', 'name': 'Output', 'type': 'benefit', 'evaluationMode': 'objective',
             'objectiveValues': {'a': 8, 'b': 4}},
            {'id': 'y', 'name': 'Cost', 'type': 'cost', 'evaluationMode': 'expert',
             'expressionDomain': {'typeKey': 'numericContinuous', 'definition': {'min': 0, 'max': 10}}}]},
        'modelParameters': {'weights': {'x': .6, 'y': .4}},
        'evaluations': [{'expert': {'id': 'one'}, 'payload': {'a': {'y': 5}, 'b': {'y': 4}}},
                        {'expert': {'id': 'two'}, 'payload': {'a': {'y': 7}, 'b': {'y': 6}}}]}
    result = execute(req)
    assert result['rawOutput']['collective_matrix'] == [[8, 6], [4, 5]]
    assert report(req, result)['facts']['available']
    altered = deepcopy(req)
    altered['evaluations'][1]['expert']['id'] = 'one'
    assert not isinstance(execute_edas(GenericModelExecutionRequest.model_validate(altered)), dict)
    req['context']['alternatives'].pop()
    req['context']['criteria'][0]['objectiveValues'].pop('b')
    for evaluation in req['evaluations']:
        evaluation['payload'].pop('b')
    result = execute(req)
    assert result['rankedAlternatives'][0]['score'] == .5
    assert result['rawOutput']['edasDistances']['nsp'] is None


def test_exact_ties_and_near_ties_do_not_follow_display_rounding():
    tied = numeric_edas([[1, 3], [3, 1]], [.5, .5], ['max', 'max'])
    assert tied['ranks'] == [1, 1] and tied['status'] == 'no-discrimination'
    assert tied['nsp'] is not None and tied['nsn'] is not None
    close = numeric_edas([[1], [1.0000000000000002], [2]], [1], ['max'], ['A','B','C'])
    assert close['ranks'] == [3,2,1]
    assert len(set(close['exactScores'])) == 3


def test_sensitivity_recomputes_weights_and_preserves_off_grid_official():
    e = calculate_evidence([[F(8), F(5)], [F(6), F(4)], [F(4), F(6)]],
        [F(3,5), F(2,5)], ['max','min'], ['A','B','C'], ['x','y'])['edasRanking']
    samples = weight_samples({'evidence': e, 'criterionId': 'x'})['samples']
    assert len(samples) == 101
    for sample in samples:
        x = sample['weight']
        # Use decimal grid coordinates, not binary subtraction artifacts.
        expected, ranks = oracle([[8,5],[6,4],[4,6]], [F(str(x)), 1-F(str(x))], ['max','min'])
        assert sample['scores'] == list(map(float, expected)) and sample['ranks'] == ranks
    # The persisted JSON weights are decimal values, so use a representable
    # off-grid decimal for a round-trip contract.
    off_grid = calculate_evidence([[F(8), F(5)], [F(6), F(4)], [F(4), F(6)]],
        [F('0.333'), F('0.667')], ['max','min'], ['A','B','C'], ['x','y'])['edasRanking']
    grid = weight_samples({'evidence': off_grid, 'criterionId': 'x'})['samples']
    assert len(grid) == 102 and next(s for s in grid if s['weight'] == .333)['ranks'] == off_grid['ranks']
