from copy import deepcopy
from fastapi.testclient import TestClient
from core.application import create_application
from models.edas.examples import EDAS_REQUEST_EXAMPLES


def test_native_analysis_and_sensitivity_entry_points():
    client = TestClient(create_application())
    request = deepcopy(EDAS_REQUEST_EXAMPLES['basic_numeric_matrix']['value'])
    response = client.post('/edas', json=request)
    assert response.status_code == 200 and response.json()['success']
    result = response.json()['data']
    context = {
        'issue': {'id': 'i', 'name': 'Test', 'description': '', 'lifecycle': {}, 'consensus': {}},
        'decisionSpace': {}, 'participants': [], 'semanticDirectory': {},
        'rounds': [{'phase': 0, 'selectedExecution': {'attemptId': 'a', 'input': request,
            'result': {'standardResult': result, 'rawOutput': result['rawOutput']}}}],
    }
    analyzed = client.post('/results-analysis/model-issue', json={'apiModelKey': 'edas', 'analysisContext': context})
    assert analyzed.status_code == 200 and analyzed.json()['success'], analyzed.text
    facts = analyzed.json()['data']['facts']
    assert facts['available'] and facts['sourcePhase'] == 0 and len(facts['keyFindings']) == 3
    e = result['rawOutput']['edasRanking']
    samples = client.post('/edas/weight-sensitivity', json={'evidence': e, 'criterionId': e['criterionIds'][0]})
    assert samples.status_code == 200 and samples.json()['success'], samples.text
    grid = samples.json()['data']['samples']
    assert len(grid) == 101 and grid[0]['weight'] == 0 and grid[-1]['weight'] == 1
    official = next(s for s in grid if s['weight'] == e['weights'][0])
    assert official['scores'] == result['rawOutput']['collective_scores'] and official['ranks'] == e['ranks']
    assert not client.post('/edas/weight-sensitivity', json={'evidence': e, 'criterionId': 'unknown'}).json()['success']
    assert not client.post('/edas/weight-sensitivity', json={'evidence': e, 'criterionId': e['criterionIds'][0], 'scores': []}).json()['success']
    assert request == EDAS_REQUEST_EXAMPLES['basic_numeric_matrix']['value']
