"""Exercise the registered HTTP route with synthetic inputs only."""
from copy import deepcopy
import asyncio
import json
from pathlib import Path

from httpx import ASGITransport, AsyncClient

from app import app
from models.vikor.examples import VIKOR_REQUEST_EXAMPLES


def request_for(matrix, directions, weights, v=.5):
    domain = {"typeKey": "numericContinuous", "definition": {"min": 0, "max": 5000}}
    criteria = [{"id": f"c{j}", "name": f"Criterion {j}", "type": direction,
                 "expressionDomain": domain} for j, direction in enumerate(directions)]
    alternatives = [{"id": f"a{i}", "name": f"Alternative {i}"} for i in range(len(matrix))]
    return {
        "context": {"alternatives": alternatives, "criteria": criteria},
        "modelParameters": {"weights": {f"c{j}": w for j, w in enumerate(weights)}, "v": v},
        "evaluations": [{"expert": {"id": "synthetic"}, "payload": {
            f"a{i}": {f"c{j}": value for j, value in enumerate(row)} for i, row in enumerate(matrix)}}],
    }


async def post_requests(*payloads):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        return [await client.post("/vikor", json=payload) for payload in payloads]


def test_published_example_through_registered_route():
    response, = asyncio.run(post_requests(request_for(
        [[1, 3000], [2, 3750], [5, 4500]], ["cost", "benefit"], [.5, .5])))
    body = response.json()
    assert response.status_code == 200 and body["success"]
    data = body["data"]
    assert data["rankedAlternatives"][0] == {
        "alternativeId": "a1", "name": "Alternative 1", "score": 1.0, "rank": 1}
    raw = data["rawOutput"]
    assert raw["solution"] == [[2.0, 0.0]]
    assert sorted(raw["flow_q"]) == [[1.0, 1.0], [2.0, 0.0], [3.0, 1.0]]
    assert data["collectiveEvaluations"]["a1"] == {"c0": 2.0, "c1": 3750.0}


def test_single_criterion_and_shared_lead_through_route():
    one, tied = [r.json() for r in asyncio.run(post_requests(
        request_for([[0], [1]], ["benefit"], [1]),
        request_for([[10, 0], [0, 10], [0, 0]], ["benefit", "benefit"], [.5, .5])))]
    assert one["success"] and one["data"]["rawOutput"]["solution"] == [[2.0, 0.0]]
    assert tied["success"]
    assert [r["rank"] for r in tied["data"]["rankedAlternatives"]] == [1, 1, 3]
    evidence = tied["data"]["rawOutput"]["vikorRanking"]
    assert evidence["status"] == "shared-lead"
    assert evidence["leaderIds"] == ["a0", "a1"] and evidence["lastIds"] == ["a2"]


def test_documented_request_still_executes():
    payload = deepcopy(VIKOR_REQUEST_EXAMPLES["basic_numeric_matrix"]["value"])
    response, = asyncio.run(post_requests(payload))
    result = response.json()
    assert result["success"]
    assert result["data"]["rawOutput"]["solution"] == [[3.0, 0.18181818181818182], [2.0, 0.5]]


def test_synthetic_tie_demo_through_registered_route():
    payload = json.loads((Path(__file__).parents[1] / "fixtures" / "vikor-tie-demo.json").read_text())
    response, = asyncio.run(post_requests(payload))
    data = response.json()["data"]
    assert [row["rank"] for row in data["rankedAlternatives"]] == [1, 1, 3, 4, 4]
    evidence = data["rawOutput"]["vikorRanking"]
    assert evidence["leaderIds"] == ["a1", "a2"] and evidence["lastIds"] == ["a4", "a5"]
