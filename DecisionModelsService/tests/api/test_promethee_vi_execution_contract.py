import asyncio
from copy import deepcopy
import httpx
from core.application import create_application
from models.promethee_vi.examples import PROMETHEE_VI_REQUEST_EXAMPLES


def test_http_execution_and_analysis():
    async def check():
        req=deepcopy(PROMETHEE_VI_REQUEST_EXAMPLES["basic_numeric_matrix"]["value"])
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=create_application()),base_url="http://test") as client:
            response=await client.post("/promethee_vi",json=req)
            assert response.status_code==200 and response.json()["success"]
            data=response.json()["data"]
            assert data["rawOutput"]["prometheeViRanking"]["version"]==1
            assert data["plotsGraphic"]==data["rawOutput"]["plots_graphic"]
            context={"issue":{"id":"test","name":"Test","description":"","lifecycle":{},"consensus":{}},
                "decisionSpace":{},"participants":[],"semanticDirectory":{},
                "rounds":[{"phase":0,"selectedExecution":{"attemptId":"attempt","input":req,
                   "result":{"standardResult":data,"rawOutput":data["rawOutput"]}}}]}
            response=await client.post("/results-analysis/model-issue",json={"apiModelKey":"promethee_vi","analysisContext":context})
            assert response.status_code==200
            assert response.json()["data"]["facts"]["available"]
            req["modelParameters"]["w_upper"]["crit-quality"]=-1
            response=await client.post("/promethee_vi",json=req)
            assert not response.json()["success"]
    asyncio.run(check())
