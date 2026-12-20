import asyncio
from copy import deepcopy

from httpx import ASGITransport, AsyncClient

from app import app
from models.vikor.executor import execute_vikor
from schemas.model_requests import GenericModelExecutionRequest


def snapshot(matrix=None, weights=None, directions=None, v=.5):
    matrix = matrix or [[10, 10, 10], [4, 2, 4], [0, 0, 0]]
    weights = weights or [.325, .35, .325]
    directions = directions or ["max", "min", "max"]
    ids = [f"a{i}" for i in range(len(matrix))]
    criteria = [f"c{i}" for i in range(len(weights))]
    source = {
        "context": {
            "alternatives": [{"id": a, "name": a} for a in ids],
            "criteria": [{"id": c, "name": c, "type": d,
                          "expressionDomain": {"typeKey": "numericContinuous"}}
                         for c, d in zip(criteria, directions)]},
        "modelParameters": {"weights": dict(zip(criteria, weights)), "v": v},
        "evaluations": [{"expert": {"id": "test"}, "payload": {
            a: dict(zip(criteria, row)) for a, row in zip(ids, matrix)}}],
    }
    result = execute_vikor(GenericModelExecutionRequest.model_validate(source))
    assert result["success"]
    raw = result["data"]["rawOutput"]
    fields = ("v", "weights_used", "flow_s", "flow_r", "flow_q", "solution",
              "collective_ranking", "collective_scores", "vikorRanking")
    return {"evidence": {"version": 1, "source": source, "base": {
        "alternativeIds": ids, "criterionIds": criteria, "weights": weights,
        "directions": directions, "matrix": matrix},
        "official": {key: raw[key] for key in fields}}, "hash": "a" * 64, "v": v}


def post(payload):
    async def run():
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            return await client.post("/experimental-lab/vikor/scenario", json=payload)
    return asyncio.run(run())


def test_native_strategy_preserves_weights_and_recomputes_compromise():
    payload = snapshot()
    payload["v"] = .75
    response = post(payload)
    assert response.status_code == 200
    raw = response.json()["data"]["rawOutput"]
    assert raw["v"] == .75 and raw["weights_used"] == [.325, .35, .325]
    assert raw["collective_ranking"] == [0, 1, 2]
    assert raw["solution"] == [[1, .25], [2, .275]]
    assert raw["vikorRanking"]["leaderIds"] == ["a0"]
    assert raw["collective_matrix"] == payload["evidence"]["base"]["matrix"]


def test_exact_ties_and_flat_policy_use_native_evidence():
    payload = snapshot([[10, 0], [0, 10], [0, 0]], [.5, .5], ["max", "max"])
    payload["v"] = .5
    raw = post(payload).json()["data"]["rawOutput"]
    assert raw["vikorRanking"]["status"] == "shared-lead"
    assert raw["vikorRanking"]["ranks"] == [1, 1, 3]
    assert raw["solution"] == []  # R is flat, so no compromise is certified.
    flat = snapshot([[1, 2], [1, 0]], [.5, .5], ["max", "max"])
    assert post(flat).json()["data"]["rawOutput"]["solution"] == []


def test_rejects_tampered_source_weights_v_ranking_and_extra_client_results():
    base = snapshot()
    cases = []
    for field in ("weights_used", "flow_q", "solution", "vikorRanking", "v"):
        value = deepcopy(base)
        value["evidence"]["official"][field] = None
        cases.append(value)
    changed = deepcopy(base)
    changed["evidence"]["source"]["evaluations"][0]["payload"]["a0"]["c0"] = 99
    cases.append(changed)
    changed = deepcopy(base)
    changed["evidence"]["base"]["weights"] = [.5, .25, .25]
    cases.append(changed)
    changed = deepcopy(base)
    changed["scores"] = [1, 0, 0]
    cases.append(changed)
    changed = deepcopy(base)
    changed["v"] = 1.01
    cases.append(changed)
    for payload in cases:
        response = post(payload)
        assert response.status_code == 422 and not response.json()["success"]
