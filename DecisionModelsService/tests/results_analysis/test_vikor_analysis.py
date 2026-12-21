"""Read-only VIKOR analysis uses each execution's own saved evidence."""
from copy import deepcopy

import pytest

from models.vikor.analysis import analyze_issue
from models.vikor.analysis.evidence import check_compromise, extract_vikor_evidence
from services.results_analysis.model_analysis import load_model_analysis_handlers


def context():
    alternatives = [{'id': f'a{i}', 'name': f'Alternative {i}'} for i in range(1, 4)]
    criteria = [{'id': 'risk', 'name': 'Risk', 'type': 'cost'},
                {'id': 'height', 'name': 'Height', 'type': 'benefit'}]
    raw = {'collective_matrix': [[1, 3000], [2, 3750], [5, 4500]],
           'matrix_used': [[1, 3000], [2, 3750], [5, 4500]], 'weights_used': [.5, .5], 'v': .5,
           'flow_s': [[2, .375], [1, .5], [3, .5]], 'flow_r': [[2, .25], [1, .5], [3, .5]],
           'flow_q': [[2, 0], [1, 1], [3, 1]], 'solution': [[2, 0], [1, 1], [3, 1]],
           'collective_ranking': [1, 0, 2], 'collective_scores': [0, 1, 0]}
    standard = {'rankedAlternatives': [{'alternativeId': alternatives[i]['id'], 'name': alternatives[i]['name'],
                                        'rank': rank, 'score': raw['collective_scores'][i]}
                                       for rank, i in enumerate(raw['collective_ranking'], 1)]}
    return {'rounds': [{'phase': 2, 'execution': {'input': {'context': {'alternatives': alternatives, 'criteria': criteria},
                                                           'modelParameters': {'weights': {'height': .5, 'risk': .5}, 'v': .5}},
                                                 'result': {'rawOutput': raw, 'standardResult': standard}}}]}


def test_published_snapshot_keeps_official_scores_but_suppresses_wrong_solution(monkeypatch):
    import pyDecision.algorithm
    monkeypatch.setattr(pyDecision.algorithm, 'vikor_method', lambda *a, **k: pytest.fail('must not rerun VIKOR'))
    result = analyze_issue(context())
    facts = result['facts']
    assert facts['sourcePhase'] == 2 and facts['available']
    assert [(a['id'], a['s'], a['r'], a['q'], a['score']) for a in facts['items']] == [
        ('a2', .375, .25, 0, 1), ('a1', .5, .5, 1, 0), ('a3', .5, .5, 1, 0)]
    assert facts['compromise'] == {'status': 'unavailable', 'reason': 'provider_compromise_discrepancy'}
    assert len(facts['keyFindings']) == len({x['kind'] for x in facts['keyFindings']}) <= 3
    assert 'does not establish a verified compromise' in result['interpretation']
    assert [v['key'] for v in result['visualizations']] == ['vikor-s-r', 'vikor-q']
    assert load_model_analysis_handlers('vikor')['analyze_issue']


def test_verified_set_and_identity_mapping_are_separate_from_ranking():
    ctx = context()
    raw = ctx['rounds'][0]['execution']['result']['rawOutput']
    raw['solution'] = [[2, 0]]
    raw['flow_s'].reverse()
    facts = extract_vikor_evidence(ctx)
    assert facts['compromise'] == {'status': 'verified', 'c1': True, 'c2': True,
                                  'threshold': .5, 'alternativeIds': ['a2']}
    assert [x['id'] for x in facts['items']] == ['a2', 'a1', 'a3']


@pytest.mark.parametrize('change', ['missing', 'nan', 'wrong-q', 'wrong-score', 'wrong-weight', 'wrong-id', 'wrong-rank', 'constant'])
def test_incomplete_or_conflicting_evidence_does_not_enable_analysis(change):
    ctx = context()
    execution = ctx['rounds'][0]['execution']
    raw = execution['result']['rawOutput']
    if change == 'missing': raw.pop('flow_r')
    if change == 'nan': raw['flow_q'][0][1] = float('nan')
    if change == 'wrong-q': raw['flow_q'][0][1] = .2
    if change == 'wrong-score': execution['result']['standardResult']['rankedAlternatives'][0]['score'] = .2
    if change == 'wrong-weight': raw['weights_used'][0] = .2
    if change == 'wrong-id': execution['input']['context']['alternatives'][1]['id'] = 'a1'
    if change == 'wrong-rank': raw['collective_ranking'] = [0, 1, 2]
    if change == 'constant':
        for row in raw['collective_matrix']: row[0] = 1
    result = analyze_issue(ctx)
    assert not result['facts']['available'] and not result['sections']
    assert result['facts']['keyFindings'] == []


def test_each_execution_uses_its_own_final_phase_and_v():
    ctx = context()
    old = deepcopy(ctx['rounds'][0]); old['phase'] = 1
    old['execution']['result']['rawOutput']['v'] = 0
    old['execution']['input']['modelParameters']['v'] = 0
    ctx['rounds'].append(old)
    assert extract_vikor_evidence(ctx)['v'] == .5
    assert extract_vikor_evidence({'rounds': [old]})['v'] == 0
    assert not extract_vikor_evidence({})['available']


def test_compromise_checks_all_conditions_and_suppresses_ties():
    s, r = [0, 1, 2], [2, 1, 0]
    assert check_compromise(s, r, [0, .5, 1], [[1, 0]])['indices'] == [0]
    assert check_compromise(s, r, [.5, 0, 1], [[2, 0], [1, .5]])['indices'] == [1, 0]
    assert check_compromise(s, r, [0, .49, 1], [[1, 0], [2, .49]])['indices'] == [0, 1]
    assert check_compromise(s, r, [.49, 0, 1], [[2, 0], [1, .49]])['indices'] == [1, 0]
    assert check_compromise(s, r, [0, 0, 1], [[1, 0]])['status'] == 'unavailable'


def test_model_analysis_endpoint_projects_real_execution_context():
    import asyncio
    from api.routers.results_analysis import analyze_model_issue
    ctx = context()
    entry = ctx['rounds'][0]
    entry['selectedExecution'] = entry.pop('execution')
    entry['selectedExecution']['attemptId'] = 'attempt-vikor'
    ctx.update(issue={}, decisionSpace={}, participants={}, semanticDirectory={})
    response = asyncio.run(analyze_model_issue({'apiModelKey': 'vikor', 'analysisContext': ctx}))
    assert response['success'] and response['data']['facts']['available']
    assert response['data']['facts']['attemptId'] == 'attempt-vikor'


def test_new_native_result_is_read_without_reexecution(monkeypatch):
    from models.vikor import run
    monkeypatch.setattr(run, 'get_plots_graphics_from_matrices', lambda *args, **kwargs: {})
    ctx = context()
    execution = ctx['rounds'][0]['execution']
    raw = run.run_vikor({'expert': [[1, 3000], [2, 3750], [5, 4500]]}, [.5, .5], ['min', 'max'])
    from models.vikor.executor import _output
    raw = _output(run_result=raw, alternative_ids=['a1', 'a2', 'a3'],
                  alternative_names=['Alternative 1', 'Alternative 2', 'Alternative 3'],
                  criterion_ids=['risk', 'height'])['rawOutput']
    execution['result']['rawOutput'] = raw
    for row in execution['result']['standardResult']['rankedAlternatives']:
        row['rank'] = raw['vikorRanking']['ranks'][int(row['alternativeId'][1:]) - 1]
    facts = analyze_issue(ctx)['facts']
    assert facts['available']
    assert facts['compromise']['status'] == 'verified'
    assert facts['compromise']['alternativeIds'] == ['a2']
    assert any(c['text'].startswith('The compromise set contains Alternative 2.') for c in facts['keyFindings'])


def test_markdown_labels_are_escaped():
    ctx = context()
    ctx['rounds'][0]['execution']['input']['context']['alternatives'][1]['name'] = '<script>[x](https://evil.test)</script>'
    ctx['rounds'][0]['execution']['result']['standardResult']['rankedAlternatives'][0]['name'] = '<script>[x](https://evil.test)</script>'
    result = analyze_issue(ctx)
    assert '<script>' not in result['interpretation']
    assert r'\<script\>' in result['interpretation']


def test_dss_extension_is_labeled_without_certifying_a_paper_compromise(monkeypatch):
    from models.vikor import run
    monkeypatch.setattr(run, 'get_plots_graphics_from_matrices', lambda *args, **kwargs: {})
    ctx = context()
    execution = ctx['rounds'][0]['execution']
    raw = run.run_vikor({'expert': [[1, 1], [1, 2], [1, 3]]}, [.5, .5], ['min', 'max'])
    from models.vikor.executor import _output
    raw = _output(run_result=raw, alternative_ids=['a1', 'a2', 'a3'],
                  alternative_names=['Alternative 1', 'Alternative 2', 'Alternative 3'],
                  criterion_ids=['risk', 'height'])['rawOutput']
    execution['result']['rawOutput'] = raw
    execution['result']['standardResult']['rankedAlternatives'] = [
        {'alternativeId': f'a{i+1}', 'name': f'Alternative {i+1}', 'rank': raw['vikorRanking']['ranks'][i], 'score': raw['collective_scores'][i]}
        for rank, i in enumerate(raw['collective_ranking'], 1)]
    facts = analyze_issue(ctx)['facts']
    assert facts['available'] and facts['method'] == 'dss_flat_terms_extension'
    assert facts['compromise']['reason'] == 'dss_flat_terms_extension'
    assert 'DSS extension' in analyze_issue(ctx)['interpretation']
    raw['solution'] = [[3, 0]]
    assert not extract_vikor_evidence(ctx)['available']


def test_synthetic_demo_findings_are_exact_and_distinct():
    from models.vikor.executor import _output
    from models.vikor.numeric_contract import numeric_vikor
    matrix = [[10, 10, 10], [4, 2, 4], [0, 0, 0]]
    ids, names = ['a1', 'a2', 'a3'], ['North design', 'Central design', 'South design']
    criteria = [{'id': 'c1', 'name': 'Capacity', 'type': 'benefit'},
                {'id': 'c2', 'name': 'Cost', 'type': 'cost'},
                {'id': 'c3', 'name': 'Reliability', 'type': 'benefit'}]
    weights = [.325, .35, .325]
    raw = numeric_vikor(matrix, weights, ['max', 'min', 'max'])
    raw.update(collective_matrix=matrix, matrix_used=matrix, plots_graphic={})
    result = _output(run_result=raw, alternative_ids=ids, alternative_names=names,
                     criterion_ids=[c['id'] for c in criteria])
    ctx = {'rounds': [{'phase': 2, 'execution': {
        'input': {'context': {'alternatives': [{'id': i, 'name': n} for i, n in zip(ids, names)],
                              'criteria': criteria},
                  'modelParameters': {'v': .5, 'weights': dict(zip(['c1', 'c2', 'c3'], weights))}},
        'result': {'rawOutput': result['rawOutput'], 'standardResult': result}}}]}
    assert [card['text'] for card in analyze_issue(ctx)['facts']['keyFindings']] == [
        'North design has the smallest overall shortfall, while Central design has the smallest setback on their most challenging criterion.',
        'The compromise set contains North design and Central design. The first option did not pull far enough ahead on the combined measure to stand alone.',
        'Focusing only on the largest setback puts Central design first. Focusing only on the overall shortfall puts North design first.',
    ]


def native_context(matrix, weights, directions, v):
    from models.vikor.executor import _output
    from models.vikor.numeric_contract import numeric_vikor
    ids = [f'a{i}' for i in range(len(matrix))]
    criteria = [{'id': f'c{j}', 'name': f'Criterion {j}', 'type': 'benefit' if d == 'max' else 'cost'}
                for j, d in enumerate(directions)]
    raw = numeric_vikor(matrix, weights, directions, v)
    raw.update(collective_matrix=matrix, matrix_used=matrix, plots_graphic={})
    result = _output(run_result=raw, alternative_ids=ids, alternative_names=ids,
                     criterion_ids=[c['id'] for c in criteria])
    return {'rounds': [{'phase': 3, 'execution': {'attemptId': 'attempt',
        'input': {'context': {'alternatives': [{'id': i, 'name': i} for i in ids], 'criteria': criteria},
                  'modelParameters': {'v': v, 'weights': dict(zip([c['id'] for c in criteria], weights))}},
        'result': {'rawOutput': result['rawOutput'], 'standardResult': result}}}]}


@pytest.mark.parametrize('v', [0, .5, 1])
def test_native_descriptors_and_affine_values_keep_source_identity(v):
    from services.results_analysis.contracts import normalize_analysis_result
    ctx = native_context([[10, 10, 10], [4, 2, 4], [0, 0, 0]], [.325, .35, .325], ['max', 'min', 'max'], v)
    result = normalize_analysis_result(analyze_issue(ctx))
    facts = result['facts']
    assert facts['sourcePhase'] == 3 and facts['attemptId'] == 'attempt'
    assert facts['analysisCapabilities'] == ['affineStrategySensitivityV1', 'criterionWeightSensitivityV1']
    assert facts['weightSensitivity']['fixedParameter'] == {'key': 'v', 'value': v}
    for line in facts['affineSensitivity']['lines']:
        assert line['recorded'] == pytest.approx((1-v) * line['atZero'] + v * line['atOne'])
    flows, index = result['visualizations']
    assert flows['descriptorVersion'] == index['descriptorVersion'] == 1
    assert flows['scale']['comparison']['reference'] != index['scale']['comparison']['reference']
    assert flows['controls'][0]['kind'] == 'seriesVisibility'
    assert len(facts['keyFindings']) <= 3
    assert 'Criteria weighting' in result['interpretation'] and 'Scope and limits' in result['interpretation']


@pytest.mark.parametrize('change', ['ranks', 'solution', 'nonfinite', 'ids', 'leader', 'boolean'])
def test_tampered_native_ranking_or_compromise_is_not_certified(change):
    ctx = native_context([[1, 3000], [2, 3750], [5, 4500]], [.5, .5], ['min', 'max'], .5)
    raw = ctx['rounds'][0]['execution']['result']['rawOutput']
    if change == 'ranks': raw['vikorRanking']['ranks'][0] = 1
    if change == 'solution': raw['solution'] = [[1, 1]]
    if change == 'nonfinite': raw['solution'][0][1] = float('nan')
    if change == 'ids': raw['vikorRanking']['alternativeIds'][0] = 'other'
    if change == 'leader': raw['vikorRanking']['leaderIds'] = ['a0']
    if change == 'boolean': raw['vikorRanking']['version'] = True
    result = analyze_issue(ctx)
    assert not result['facts']['available'] and not result['sections']
    assert result['facts']['keyFindings'] == []


def test_native_ties_and_flat_terms_are_preserved_in_analysis():
    tied = native_context([[10, 0], [0, 10], [0, 0]], [.5, .5], ['max', 'max'], .5)
    facts = analyze_issue(tied)['facts']
    assert facts['available'] and [x['rank'] for x in facts['items']] == [1, 1, 3]
    assert facts['compromise']['reason'] == 'dss_flat_terms_extension'
    flat = analyze_issue(native_context([[1], [1]], [1], ['max'], .5))['facts']
    assert flat['available'] and flat['compromise']['status'] == 'unavailable'
    assert flat['strategyLeaders'] == {'zero': [], 'one': []}
    assert flat['keyFindings'] == []


def test_legacy_near_ties_do_not_certify_shortfall_or_tradeoff_leaders():
    ctx = native_context([[1, 1], [1, 0], [0, 0]], [1 - 1e-12, 1e-12], ['max', 'max'], .5)
    del ctx['rounds'][0]['execution']['result']['rawOutput']['vikorRanking']
    result = analyze_issue(ctx)
    assert result['facts']['available']
    assert result['facts']['shortfallLeaders'] == {'s': [], 'r': []}
    assert not any(card['kind'] in ('shortfalls', 'tradeoff') for card in result['facts']['keyFindings'])
    assert 'stored precision' in result['interpretation']
