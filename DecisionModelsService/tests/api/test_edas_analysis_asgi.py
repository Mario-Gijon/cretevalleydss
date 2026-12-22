import asyncio
from copy import deepcopy

import httpx

from core.application import create_application
from models.edas.examples import EDAS_REQUEST_EXAMPLES


def test_edas_routes_with_in_process_transport(monkeypatch):
    # Keep the bounded synthetic calculation on this event loop in restricted sandboxes.
    async def inline(function, *args):
        return function(*args)

    monkeypatch.setattr('api.routers.edas_sensitivity.run_in_threadpool', inline)

    async def exercise():
        req = deepcopy(EDAS_REQUEST_EXAMPLES['basic_numeric_matrix']['value'])
        original = deepcopy(req)
        transport = httpx.ASGITransport(app=create_application())
        async with httpx.AsyncClient(transport=transport, base_url='http://synthetic.test') as client:
            run = (await client.post('/edas', json=req)).json()
            assert run['success']
            output = run['data']
            context = {'issue': {'id': 'i', 'name': 'Synthetic', 'description': '', 'lifecycle': {}, 'consensus': {}},
                'decisionSpace': {}, 'participants': [], 'semanticDirectory': {}, 'rounds': [{'phase': 0,
                'selectedExecution': {'attemptId': 'a' * 24, 'startedAt': 'start', 'completedAt': 'end', 'input': req,
                    'result': {'standardResult': output, 'rawOutput': output['rawOutput']}}}]}
            analysis = (await client.post('/results-analysis/model-issue', json={'apiModelKey': 'edas', 'analysisContext': context})).json()
            assert analysis['success']
            facts = analysis['data']['facts']
            assert facts['analysisCapabilities'] == ['criterionWeightSensitivityV1']
            evidence = output['rawOutput']['edasRanking']
            body = {'evidence': evidence, 'criterionId': evidence['criterionIds'][0]}
            response = (await client.post('/edas/weight-sensitivity', json=body)).json()
            assert response['success'] and len(response['data']['samples']) == 101
            sample = next(s for s in response['data']['samples'] if s['weight'] == evidence['weights'][0])
            assert sample['scores'] == output['rawOutput']['collective_scores']
            assert sample['ranks'] == evidence['ranks']
            assert not (await client.post('/edas/weight-sensitivity', json={**body, 'criterionId': 'unknown'})).json()['success']
        assert req == original

    asyncio.run(exercise())
