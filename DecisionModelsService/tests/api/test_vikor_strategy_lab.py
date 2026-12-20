import asyncio
from copy import deepcopy
from fractions import Fraction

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


def post_weights(payload):
    async def run():
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            return await client.post("/experimental-lab/vikor/weight-sensitivity", json=payload)
    return asyncio.run(run())


def test_weight_samples_recompute_native_flows_and_preserve_proportional_ties(monkeypatch):
    from models.vikor import experimental_lab
    native = experimental_lab.numeric_vikor
    calls = []

    def observe(matrix, weights, directions, v):
        result = native(matrix, weights, directions, v)
        calls.append((list(weights), result))
        return result

    monkeypatch.setattr(experimental_lab, "numeric_vikor", observe)
    evidence = snapshot()["evidence"]
    original = deepcopy(evidence)
    response = post_weights({"evidence": evidence, "criterionId": "c1"})
    assert response.status_code == 200 and evidence == original
    data = response.json()["data"]
    assert data["v"] == .5 and data["criterionId"] == "c1"
    samples = {s["weight"]: s for s in data["samples"]}
    assert len(samples) == 12
    for weight, expected in {
        0: [0, Fraction(3, 5), 1],
        .35: [Fraction(1, 2), Fraction(11, 60), Fraction(57, 62)],
        .5: [1, 0, Fraction(9, 14)],
        1: [1, Fraction(1, 5), 0],
    }.items():
        assert samples[weight]["scores"] == [float(q) for q in expected]
    weights, result = next((w, r) for w, r in calls if w[1] == Fraction(1, 2))
    assert weights == [Fraction(1, 4), Fraction(1, 2), Fraction(1, 4)]
    assert dict(result["flow_s"]) == {1: .5, 2: .4, 3: .5}
    assert dict(result["flow_r"]) == {1: .5, 2: .15, 3: .25}


def test_weight_samples_use_exact_fractions_for_ties_and_reject_ambiguous_or_forged_input(monkeypatch):
    from models.vikor import experimental_lab
    native = experimental_lab.numeric_vikor
    vectors = []

    def observe(matrix, weights, directions, v):
        vectors.append(list(weights))
        return native(matrix, weights, directions, v)

    monkeypatch.setattr(experimental_lab, "numeric_vikor", observe)
    evidence = snapshot([[10, 0, 10], [10, 0, 10], [0, 10, 0]], [.25, .25, .5], ["max", "min", "max"])["evidence"]
    result = post_weights({"evidence": evidence, "criterionId": "c0"})
    assert result.status_code == 200
    assert any(all(isinstance(w, Fraction) for w in vector) for vector in vectors)
    assert all(sum(vector) == 1 for vector in vectors[1:])
    assert [Fraction(1, 5), Fraction(4, 15), Fraction(8, 15)] in vectors
    assert all(s["ranks"][0] == s["ranks"][1] for s in result.json()["data"]["samples"])
    for changes in ({"criterionId": "missing"}, {"criterionId": "c0", "scores": [1, 0, 0]},
                    {"criterionId": "c0", "weights": [1, 0, 0]}):
        assert post_weights({"evidence": evidence, **changes}).status_code == 422
    tampered = deepcopy(evidence)
    tampered["official"]["flow_q"][0][1] = .123
    assert post_weights({"evidence": tampered, "criterionId": "c0"}).status_code == 422
    single = snapshot([[10], [0]], [1], ["max"])["evidence"]
    assert post_weights({"evidence": single, "criterionId": "c0"}).status_code == 422
    zero = snapshot([[10, 0], [0, 10]], [1, 0], ["max", "min"])["evidence"]
    assert post_weights({"evidence": zero, "criterionId": "c0"}).status_code == 422
    unnormalized = snapshot([[10, 0], [0, 10]], [.5, .4995], ["max", "min"])["evidence"]
    assert post_weights({"evidence": unnormalized, "criterionId": "c0"}).status_code == 422
