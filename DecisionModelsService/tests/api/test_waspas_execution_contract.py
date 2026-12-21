import asyncio
import json
from copy import deepcopy
import httpx
from core.application import create_application
from models.waspas.examples import WASPAS_REQUEST_EXAMPLES


def test_waspas_user_entry_points():
    async def check():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=create_application()), base_url="http://test") as client:
            request = deepcopy(WASPAS_REQUEST_EXAMPLES["basic_numeric_matrix"]["value"])
            before = deepcopy(request)
            response = await client.post("/waspas", json=request)
            assert response.status_code == 200 and response.json()["success"], response.text
            result = response.json()["data"]
            e = result["rawOutput"]["waspasRanking"]
            context = {"issue":{"id":"test","name":"Test","description":"","lifecycle":{},"consensus":{}},
                "decisionSpace":{},"participants":[],"semanticDirectory":{},
                "rounds":[{"phase":0,"selectedExecution":{"attemptId":"a","startedAt":"2026-01-01",
                    "completedAt":"2026-01-01","input":request,"result":{"standardResult":result,"rawOutput":result["rawOutput"]}}}]}
            analysis = await client.post("/results-analysis/model-issue",json={"apiModelKey":"waspas","analysisContext":context})
            assert analysis.status_code == 200 and analysis.json()["data"]["facts"]["available"], analysis.text
            assert 0 < len(analysis.json()["data"]["facts"]["keyFindings"]) <= 3
            response = await client.post("/waspas/weight-sensitivity",json={"evidence":e,"criterionId":e["criterionIds"][0]})
            assert response.status_code == 200 and response.json()["success"], response.text
            grid = response.json()["data"]["samples"]
            assert len(grid) == 101 and grid[45]["scores"] == result["rawOutput"]["collective_scores"]
            response = await client.post("/waspas/weight-sensitivity",json={"evidence":{**e,"lambda":2},"criterionId":e["criterionIds"][0]})
            assert response.status_code == 422
            response = await client.post("/waspas/weight-sensitivity",content=b"x"*(4*1024*1024+1))
            assert response.status_code == 413
            variant = {"hash":"a"*64,"weights":e["weights"],"lambda":e["lambda"]}
            response = await client.post("/experimental-lab/waspas/variants",json={"evidence":e,"variants":[variant]})
            assert response.status_code == 200 and response.json()["success"], response.text
            assert response.json()["data"]["variants"][0]["scores"] == result["rawOutput"]["collective_scores"]
            response = await client.post("/experimental-lab/waspas/variants",json={"evidence":e,"variants":[variant,variant]})
            assert response.status_code == 422
            response = await client.post("/experimental-lab/waspas/variants",content=b"x"*(4*1024*1024+1))
            assert response.status_code == 413
            scenario = {"version":1,"evidence":e,"variant":{"hash":"b"*64,"weights":e["weights"],"lambda":e["lambda"]}}
            response = await client.post("/experimental-lab/waspas/scenario-v1",json=scenario)
            assert response.status_code == 200 and response.json()["success"], response.text
            raw = response.json()["data"]["rawOutput"]
            assert raw["waspasRanking"] == e
            assert raw["collective_scores"] == result["rawOutput"]["collective_scores"]
            edited = deepcopy(scenario)
            edited["variant"].update({"weights":[.25,.25,.5],"lambda":0})
            response = await client.post("/experimental-lab/waspas/scenario-v1",json=edited)
            assert response.status_code == 200 and response.json()["success"], response.text
            raw = response.json()["data"]["rawOutput"]
            assert raw["collective_matrix"] == result["rawOutput"]["collective_matrix"]
            assert raw["waspasRanking"]["weights"] == [.25,.25,.5]
            assert raw["collective_scores"] == raw["wpm_scores"]
            for change in (
                lambda p: p["evidence"]["scoreDecimals"].__setitem__(0,"0"),
                lambda p: p["variant"].update(weights=[.2,.2,.2]),
                lambda p: p["variant"].update(lambda_value=1),
                lambda p: p["variant"].update({"lambda":2}),
                lambda p: p["variant"].update(weights=[float("nan"),.5,.5]),
            ):
                bad = deepcopy(scenario)
                change(bad)
                response = await client.post("/experimental-lab/waspas/scenario-v1",content=json.dumps(bad),
                    headers={"Content-Type":"application/json"})
                assert response.status_code == 422, response.text
            response = await client.post("/experimental-lab/waspas/scenario-v1",content=b"x"*(4*1024*1024+1))
            assert response.status_code == 413
            assert request == before
    asyncio.run(check())
