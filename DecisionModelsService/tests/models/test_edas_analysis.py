from copy import deepcopy

from models.edas.analysis import analyze_issue
from models.edas.examples import EDAS_REQUEST_EXAMPLES
from models.edas.executor import execute_edas
from schemas.model_requests import GenericModelExecutionRequest
from services.model_manifest_service import build_model_manifest
from services.results_analysis.generic_analysis.alternative_relationships import alternative_relationships
from services.results_analysis.visualization_contract import validate_descriptor


def request():
    return deepcopy(EDAS_REQUEST_EXAMPLES['basic_numeric_matrix']['value'])


def result(req):
    response = execute_edas(GenericModelExecutionRequest.model_validate(req))
    assert response['success']
    return response['data']


def context(req, output, phase=0, attempt='a' * 24):
    return {'rounds': [{'phase': phase, 'execution': {'attemptId': attempt, 'input': req,
        'result': {'standardResult': output, 'rawOutput': output['rawOutput']}}}]}


def test_real_manifest_declares_closed_edas_weights_capability():
    model = next(m for m in build_model_manifest()['models'] if m['apiModelKey'] == 'edas')
    assert model['evaluationStructureKey'] == 'alternativeCriteriaMatrix'
    assert model['apiEndpoint']['path'] == '/edas'
    assert model['usesCriteriaWeights'] and model['usesCriterionTypes']
    assert not model['supportsConsensus']
    assert {d['typeKey'] for d in model['supportedExpressionDomains']} == {'numericContinuous', 'numericDiscrete'}
    assert model['experimentalLabCapability'] == {'version': 1, 'contract': 'edasNumericWeightsV1'}
    assert model['objectiveValueCapabilities'] is None


def test_one_expert_has_verified_charts_and_read_only_capability():
    req = request()
    req['evaluations'] = req['evaluations'][:1]
    output = result(req)
    ctx = context(req, output, phase=2)
    original = deepcopy(ctx)
    analysis = analyze_issue(ctx)
    facts = analysis['facts']
    assert ctx == original
    assert facts['sourcePhase'] == 2 and facts['attemptId'] == 'a' * 24
    assert facts['analysisCapabilities'] == ['criterionWeightSensitivityV1']
    assert facts['weightSensitivity']['transport'] == 'edasWeightsV1'
    assert facts['weightSensitivity']['min'] == 0 and facts['weightSensitivity']['max'] == 1
    assert facts['keyFindingsVersion'] == 1
    assert 0 < len(facts['keyFindings']) <= 3
    assert len({c['kind'] for c in facts['keyFindings']}) == len(facts['keyFindings'])
    charts = analysis['visualizations']
    assert [c['key'] for c in charts] == ['edas-average-distances', 'edas-weighted-distances']
    assert all(validate_descriptor(c) == c and c['info']['details'] for c in charts)
    assert charts[0]['scale']['kind'] == 'diverging' and charts[0]['scale']['center'] == 0
    assert 'arithmetic means' not in analysis['interpretation']


def test_tampering_and_missing_attempt_do_not_offer_sensitivity():
    req = request()
    output = result(req)
    unbound = analyze_issue(context(req, output, attempt=None))
    assert unbound['facts']['available'] and unbound['facts']['analysisCapabilities'] == []
    assert 'weightSensitivity' not in unbound['facts']
    output['rawOutput']['edasDistances']['sp'][0] += 0.1
    analysis = analyze_issue(context(req, output))
    assert not analysis['facts']['available']
    assert analysis['facts']['keyFindings'] == []
    assert analysis['visualizations'] == []
    assert analysis['facts']['analysisCapabilities'] == []


def test_sensitivity_requires_a_supported_snapshot_and_normalized_weights():
    req = request()
    req['modelParameters']['weights'] = {'crit-quality': .4, 'crit-cost': .3, 'crit-delivery': .2}
    analysis = analyze_issue(context(req, result(req)))
    assert analysis['facts']['available'] and analysis['facts']['analysisCapabilities'] == []
    assert 'weightSensitivity' not in analysis['facts']
    req = request()
    output = result(req)
    assert analyze_issue(context(req, output, attempt='invalid'))['facts']['analysisCapabilities'] == []
    ctx = context(req, output)
    ctx['rounds'][0]['execution']['result']['standardResult']['rankedAlternatives'][0] = None
    assert not analyze_issue(ctx)['facts']['available']


def test_flat_and_single_criterion_avoid_unsupported_claims():
    req = request()
    for evaluation in req['evaluations']:
        for row in evaluation['payload'].values():
            for key in row:
                row[key] = 4
    analysis = analyze_issue(context(req, result(req)))
    assert analysis['facts']['status'] == 'no-discrimination'
    assert len(analysis['facts']['keyFindings']) == 1
    assert analysis['visualizations'] == []
    assert '0.5' in analysis['facts']['keyFindings'][0]['text']
    req = request()
    req['context']['criteria'] = req['context']['criteria'][:1]
    req['modelParameters']['weights'] = {'crit-quality': 1}
    for evaluation in req['evaluations']:
        for row in evaluation['payload'].values():
            for key in list(row):
                if key != 'crit-quality':
                    del row[key]
    analysis = analyze_issue(context(req, result(req)))
    assert analysis['facts']['available'] and analysis['facts']['analysisCapabilities'] == []


def test_same_extreme_alternatives_share_one_finding():
    req = request()
    removed = req['context']['alternatives'].pop()['id']
    for evaluation in req['evaluations']:
        evaluation['payload'].pop(removed)
    analysis = analyze_issue(context(req, result(req)))
    findings = analysis['facts']['keyFindings']
    assert len(findings) == 2
    assert 'both the largest weighted favorable distance and the smallest weighted unfavorable distance' in findings[0]['text']


def test_general_relationships_use_recorded_scores_and_preserve_ties():
    req = request()
    output = result(req)
    ranks = output['rankedAlternatives']
    rounds = [{'phase': 0, 'execution': {'ranking': ranks}}]
    rel = alternative_relationships({}, rounds)
    pairs = rel['phases'][0]['pairs']
    scores = [r['score'] for r in ranks]
    span = max(scores) - min(scores)
    by_id = {r['alternativeId']: r['score'] for r in ranks}
    assert len(pairs) == 3
    for pair in pairs:
        expected = abs(by_id[pair['leftAlternativeId']] - by_id[pair['rightAlternativeId']]) / span
        assert pair['relativeSeparation'] == expected
    tied = [{'alternativeId': 'a', 'rank': 1, 'score': 1}, {'alternativeId': 'b', 'rank': 1, 'score': 1},
            {'alternativeId': 'c', 'rank': 3, 'score': 0}]
    pairs = alternative_relationships({}, [{'phase': 0, 'execution': {'ranking': tied}}])['phases'][0]['pairs']
    assert next(p for p in pairs if {p['leftAlternativeId'], p['rightAlternativeId']} == {'a', 'b'})['relativeSeparation'] == 0
