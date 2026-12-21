import asyncio
from copy import deepcopy

import httpx

from core.application import create_application
from models.marcos.examples import MARCOS_REQUEST_EXAMPLES
from models.marcos.executor import execute_marcos
from schemas.model_requests import GenericModelExecutionRequest


def test_http_execution_analysis_and_read_only_sensitivity(monkeypatch):
    # The restricted test runner cannot wake the event loop from worker threads.
    # Exercise the HTTP contract inline; the numerical worker is tested separately.
    async def inline(function, *args):
        return function(*args)
    monkeypatch.setattr("api.routers.marcos_sensitivity.run_in_threadpool", inline)
    async def check():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=create_application()), base_url="http://test") as client:
            req = deepcopy(MARCOS_REQUEST_EXAMPLES["basic_numeric_matrix"]["value"])
            response = await client.post("/marcos", json=req)
            assert response.status_code == 200 and response.json()["success"]
            result = response.json()["data"]
            evidence = result["rawOutput"]["marcosRanking"]
            context = {"issue": {"id": "test", "name": "Test", "description": "", "lifecycle": {}, "consensus": {}},
                "decisionSpace": {}, "participants": [], "semanticDirectory": {},
                "rounds": [{"phase": 0, "selectedExecution": {"attemptId": "attempt", "input": req,
                    "result": {"standardResult": result, "rawOutput": result["rawOutput"]}}}]}
            response = await client.post("/results-analysis/model-issue", json={"apiModelKey": "marcos", "analysisContext": context})
            assert response.status_code == 200 and response.json()["data"]["facts"]["available"]
            response = await client.post("/marcos/weight-sensitivity", json={"evidence": evidence, "criterionId": evidence["criterionIds"][0]})
            assert response.status_code == 200 and len(response.json()["data"]["samples"]) == 101
            response = await client.post("/marcos/weight-sensitivity", json={"evidence": {**evidence, "version": 2}, "criterionId": "x"})
            assert response.status_code == 422
            response = await client.post("/marcos/weight-sensitivity", content=b"x" * (4 * 1024 * 1024 + 1))
            assert response.status_code == 413
    asyncio.run(check())


def test_shared_numeric_input_v1_v2_and_malformed_cells():
    req = deepcopy(MARCOS_REQUEST_EXAMPLES["basic_numeric_matrix"]["value"])
    def run(value):
        return execute_marcos(GenericModelExecutionRequest.model_validate(value))
    for value in (True, "8", float("inf"), -1, 11):
        bad = deepcopy(req)
        bad["evaluations"][0]["payload"]["alt-supplier-a"]["crit-quality"] = value
        assert not isinstance(run(bad), dict)
    bad = deepcopy(req)
    bad["context"]["criteria"][1]["id"] = bad["context"]["criteria"][0]["id"]
    assert not isinstance(run(bad), dict)
    bad = deepcopy(req)
    bad["modelParameters"]["weights"]["unknown"] = .1
    assert not isinstance(run(bad), dict)
    bad = deepcopy(req)
    bad["evaluations"][0]["payload"]["unknown"] = {}
    assert not isinstance(run(bad), dict)
    v2 = deepcopy(req)
    v2["context"]["issue"]["inputContractVersion"] = 2
    criteria = v2["context"]["criteria"]
    for c in criteria:
        c["evaluationMode"] = "expert"
    criteria[0]["evaluationMode"] = "objective"
    ids = [a["id"] for a in v2["context"]["alternatives"]]
    criteria[0]["objectiveValues"] = dict(zip(ids, [8,7,9]))
    for evaluation in v2["evaluations"]:
        for row in evaluation["payload"].values():
            del row[criteria[0]["id"]]
    assert run(v2)["success"]
    criteria[0]["objectiveValues"].pop(ids[0])
    assert not isinstance(run(v2), dict)
