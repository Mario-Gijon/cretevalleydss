import asyncio
from copy import deepcopy

import httpx
import pytest

from app import app
from models.topsis.experimental_lab import run_weight_lab
from test_topsis_h1 import _analysis, _post, _request


@pytest.mark.parametrize("version,mode", [(1, "ordinal"), (2, "competition")])
def test_scenario_materialization_matches_official_and_is_analyzable(version, mode):
    original_request = _request(version)
    original = _post("/topsis", original_request)["data"]
    request = deepcopy(original_request)
    request["modelParameters"]["weights"] = {"benefit": .8, "cost": .2}
    expected = _post("/topsis", request)["data"]
    payload = {"evidence": original["rawOutput"]["numericEvidence"], "rankingMode": mode,
               "variants": [{"hash": "a" * 64, "weights": [.8, .2]}]}

    async def send():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post("/experimental-lab/topsis/scenario", json=payload)
            assert response.status_code == 200, response.text
            return response.json()["data"]

    materialized = asyncio.run(send())
    raw = materialized["rawOutput"]
    assert materialized["hash"] == "a" * 64
    for field in ("collective_matrix", "matrix_used", "collective_scores", "collective_ranking", "ranks",
                  "discriminates", "numericEvidence"):
        assert raw[field] == expected["rawOutput"][field]
    expected["rawOutput"] = raw
    analysis = _analysis(request, expected)
    assert analysis["facts"]["idealDistances"]["available"] is True
    charts = {item["key"]: item for item in analysis["visualizations"]}
    assert charts["topsis-numeric-closeness"]["data"]["categoryIds"] == [
        item["alternativeId"] for item in expected["rankedAlternatives"]
    ]
    points = charts["topsis-numeric-ideal-distances"]["data"]["series"][0]["points"]
    assert {alternative for point in points for alternative in point["alternativeIds"]} == {
        item["alternativeId"] for item in expected["rankedAlternatives"]
    }


def test_scenario_endpoint_rejects_extra_fields_invalid_evidence_and_unbounded_variants():
    original = _post("/topsis", _request(2))["data"]
    payload = {"evidence": original["rawOutput"]["numericEvidence"], "rankingMode": "competition",
               "variants": [{"hash": "a" * 64, "weights": [.6, .4]}]}

    async def send():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            for change in ("extra", "type", "count", "stale"):
                bad = deepcopy(payload)
                if change == "extra":
                    bad["scores"] = [1, 0]
                elif change == "type":
                    bad["variants"][0]["weights"][0] = "0.6"
                elif change == "count":
                    bad["variants"] *= 2
                else:
                    bad["evidence"]["weightedMatrix"][0][0] += .2
                response = await client.post("/experimental-lab/topsis/scenario", json=bad)
                assert response.status_code == 422
            oversized = await client.post("/experimental-lab/topsis/scenario", content=b"x" * (4 * 1024 * 1024 + 1))
            assert oversized.status_code == 413
    asyncio.run(send())
    with pytest.raises(ValueError):
        run_weight_lab({**payload, "variants": payload["variants"] * 2}, materialize=True)
