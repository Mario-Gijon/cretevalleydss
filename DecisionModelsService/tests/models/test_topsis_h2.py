import asyncio
from copy import deepcopy

import httpx
import pytest

from app import app
from models.topsis.definition import MODEL_DEFINITION
from models.topsis.experimental_lab import _normalized_snapshot, run_weight_lab
from models.topsis.numeric_contract import numeric_topsis
from services.model_manifest_service import build_model_manifest


def evidence():
    return numeric_topsis(
        [[8, 2, 0], [4, 1, 0], [6, 5, 0]], [.4, .35, .25],
        ["max", "min", "max"], alternative_ids=["a", "b", "c"],
        criterion_ids=["x", "y", "z"],
    )["numericEvidence"]


def request():
    return {"evidence": evidence(), "rankingMode": "competition", "variants": [
        {"hash": f"{i:064x}", "weights": weights}
        for i, weights in enumerate(([.4, .35, .25], [.8, .2, 0], [0, 0, 1]))
    ]}


def test_capability_is_declared_and_published_only_for_numeric_topsis():
    assert MODEL_DEFINITION.experimental_lab_capability == {
        "version": 1, "contract": "topsisNumericWeightsV1"
    }
    models = build_model_manifest()["models"]
    assert [m["apiModelKey"] for m in models if m["experimentalLabCapability"]] == ["topsis", "vikor"]


def test_variants_match_official_numeric_execution_without_changing_evidence():
    payload = request()
    before = deepcopy(payload)
    result = run_weight_lab(payload)
    base = payload["evidence"]["base"]
    for entry, variant in zip(result["variants"], payload["variants"]):
        expected = numeric_topsis(base["matrix"], variant["weights"], base["directions"],
                                  alternative_ids=base["alternativeIds"], criterion_ids=base["criterionIds"])
        assert entry["scores"] == pytest.approx(expected["collective_scores"])
        assert entry["ranking"] == expected["collective_ranking"]
        assert entry["ranks"] == expected["ranks"]
        assert entry["discriminates"] == expected["discriminates"]
    assert payload == before


def test_normalized_snapshot_is_reused_and_scoped_by_ids_and_values():
    _normalized_snapshot.cache_clear()
    payload = request()
    run_weight_lab(payload)
    run_weight_lab(payload)
    assert _normalized_snapshot.cache_info().hits == 1
    payload["evidence"]["base"]["alternativeIds"][0] = "different"
    run_weight_lab(payload)
    assert _normalized_snapshot.cache_info().misses == 2


def test_official_weights_may_have_rounding_difference():
    original = numeric_topsis([[8, 2], [4, 1]], [.333, .666], ["max", "min"],
                              alternative_ids=["a", "b"], criterion_ids=["x", "y"])
    result = run_weight_lab({"evidence": original["numericEvidence"], "rankingMode": "competition",
                            "variants": [{"hash": "a" * 64, "weights": [.5, .5]}]})
    assert len(result["variants"]) == 1


def test_legacy_ordinal_ties_follow_official_order():
    original = numeric_topsis([[1], [1], [1]], [1], ["max"],
                              alternative_ids=["a", "b", "c"], criterion_ids=["x"])
    e = original["numericEvidence"]
    e["ranking"], e["ranks"] = [2, 1, 0], [3, 2, 1]
    result = run_weight_lab({"evidence": e, "rankingMode": "ordinal",
                            "variants": [{"hash": "a" * 64, "weights": [1]}]})
    assert result["variants"][0]["ranking"] == [2, 1, 0]
    assert result["variants"][0]["ranks"] == [3, 2, 1]


@pytest.mark.parametrize("change", ["stale", "matrix", "direction", "weight", "duplicate", "count", "extra", "nan"])
def test_invalid_or_unbounded_requests_rejected(change):
    payload = request()
    if change == "stale":
        payload["evidence"]["weightedMatrix"][0][0] += .1
    elif change == "matrix":
        payload["evidence"]["base"]["matrix"].pop()
    elif change == "direction":
        payload["evidence"]["base"]["directions"][0] = "unknown"
    elif change == "weight":
        payload["variants"][0]["weights"] = [.8, .8, 0]
    elif change == "duplicate":
        payload["variants"][1]["hash"] = payload["variants"][0]["hash"]
    elif change == "count":
        payload["variants"] *= 41
    elif change == "extra":
        payload["result"] = {}
    elif change == "nan":
        payload["variants"][0]["weights"][0] = float("nan")
    with pytest.raises(ValueError):
        run_weight_lab(payload)


def test_asgi_endpoint_and_validation():
    async def check():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post("/experimental-lab/topsis", json=request())
            assert response.status_code == 200
            assert len(response.json()["data"]["variants"]) == 3
            invalid = await client.post("/experimental-lab/topsis", json={"evidence": {}})
            assert invalid.status_code == 422
            assert invalid.json()["error"]["code"] == "LAB_INPUT_INVALID"
            oversized = await client.post("/experimental-lab/topsis", content=b"x" * (4 * 1024 * 1024 + 1))
            assert oversized.status_code == 413
    asyncio.run(check())
