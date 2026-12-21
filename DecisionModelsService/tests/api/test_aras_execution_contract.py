import asyncio
import httpx

from core.application import create_application
from models.aras.examples import ARAS_REQUEST_EXAMPLES


def test_aras_http_execution_and_read_only_sensitivity():
    async def check():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=create_application()), base_url="http://test") as client:
            request = ARAS_REQUEST_EXAMPLES["basic_numeric_matrix"]["value"]
            response = await client.post("/aras", json=request)
            assert response.status_code == 200 and response.json()["success"]
            result = response.json()["data"]
            evidence = result["rawOutput"]["arasRanking"]
            context = {"issue": {"id": "test", "name": "Test", "description": "", "lifecycle": {}, "consensus": {}},
                "decisionSpace": {}, "participants": [], "semanticDirectory": {},
                "rounds": [{"phase": 0, "selectedExecution": {"attemptId": "a", "input": request,
                    "result": {"standardResult": result, "rawOutput": result["rawOutput"]}}}]}
            response = await client.post("/results-analysis/model-issue", json={"apiModelKey": "aras", "analysisContext": context})
            assert response.status_code == 200 and response.json()["data"]["facts"]["available"]
            response = await client.post("/aras/weight-sensitivity", json={"evidence": evidence, "criterionId": evidence["criterionIds"][0]})
            assert response.status_code == 200 and len(response.json()["data"]["samples"]) == 101
            response = await client.post("/aras/weight-sensitivity", json={"evidence": {**evidence, "version": 2}, "criterionId": "x"})
            assert response.status_code == 422
            response = await client.post("/aras/weight-sensitivity", content=b"x" * (4 * 1024 * 1024 + 1))
            assert response.status_code == 413
    asyncio.run(check())
