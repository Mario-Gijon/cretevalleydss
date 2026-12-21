import asyncio
from copy import deepcopy
import json
import math
import sys

import httpx
import pytest

from models.topsis.analysis import analyze_issue
from models.topsis.examples import TOPSIS_REQUEST_EXAMPLES
from models.topsis.numeric_contract import arithmetic_mean, numeric_topsis
from models.topsis.run import run_topsis
from models.borda.examples import BORDA_REQUEST_EXAMPLES


def _request(version):
    request = deepcopy(TOPSIS_REQUEST_EXAMPLES["basic_numeric_matrix"]["value"])
    context = request["context"]
    context["issue"]["inputContractVersion"] = version
    context["alternatives"] = [{"id": "z", "name": "A"}, {"id": "a", "name": "B"}]
    context["criteria"] = [
        {"id": "benefit", "name": "Benefit", "type": "benefit",
         "expressionDomain": {"typeKey": "numericContinuous", "definition": {"min": 0, "max": 10}}},
        {"id": "cost", "name": "Cost", "type": "cost",
         "expressionDomain": {"typeKey": "numericContinuous", "definition": {"min": 0, "max": 10}}},
    ]
    request["modelParameters"] = {"weights": {"cost": 0.4, "benefit": 0.6}}
    if version == 2:
        for criterion in context["criteria"]:
            criterion["evaluationMode"] = "objective"
            criterion["objectiveValues"] = {"z": 3, "a": 4}
        request["evaluations"] = []
    else:
        request["evaluations"] = [
            {"expert": {"id": "e1"}, "payload": {"z": {"benefit": 2, "cost": 4}, "a": {"benefit": 3, "cost": 5}}},
            {"expert": {"id": "e2"}, "payload": {"z": {"benefit": 4, "cost": 2}, "a": {"benefit": 5, "cost": 3}}},
        ]
    return request


def _post(path, payload):
    # In-process ASGI requests do not need a listening server or a thread portal.
    from core.application import create_application

    async def send():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=create_application()), base_url="http://test"
        ) as client:
            response = await client.post(path, json=payload)
            assert response.status_code == 200
            return response.json()

    return asyncio.run(send())


def _analysis(request, data):
    return analyze_issue({"rounds": [{"phase": 0, "execution": {
        "input": request, "result": {
            "standardResult": {key: value for key, value in data.items() if key != "rawOutput"},
            "rawOutput": data["rawOutput"],
        },
    }}]})


def test_manual_benefit_cost_and_detached_evidence():
    matrix, weights, directions = [[3, 3], [4, 4]], [0.6, 0.4], ["max", "min"]
    result = numeric_topsis(matrix, weights, directions, alternative_ids=["z", "a"], criterion_ids=["b", "c"])
    assert result["collective_scores"] == pytest.approx([0.4, 0.6])
    assert result["collective_ranking"] == [1, 0]
    evidence = result["numericEvidence"]
    assert evidence["base"]["alternativeIds"] == ["z", "a"]
    assert evidence["positiveIdeal"] == pytest.approx([0.48, 0.24])
    assert evidence["negativeIdeal"] == pytest.approx([0.36, 0.32])
    assert evidence["positiveDistances"] == pytest.approx([0.12, 0.08])
    assert evidence["negativeDistances"] == pytest.approx([0.08, 0.12])
    matrix[0][0] = 100
    weights[0] = 0
    result["matrix_used"][0][0] = 0
    result["collective_scores"][0] = 1
    assert evidence["base"]["matrix"][0][0] == 3
    assert evidence["base"]["weights"] == [0.6, 0.4]
    assert evidence["weightedMatrix"][0][0] == pytest.approx(0.36)
    assert evidence["scores"][0] == pytest.approx(0.4)
    json.dumps(evidence, allow_nan=False)


def test_scale_extremes_and_degenerate_cases():
    matrix = [[-3, 2, 0], [1, 4, 0], [4, 1, 0]]
    reference = numeric_topsis(matrix, [0.6, 0.4, 0], ["max", "min", "max"])
    scaled = numeric_topsis([[x * 1e300, y * 1e-300, z] for x, y, z in matrix],
                            [0.6, 0.4, 0], ["max", "min", "max"])
    assert scaled["collective_scores"] == pytest.approx(reference["collective_scores"], abs=1e-14)
    extremes = numeric_topsis([[-1e308, 5e-324], [1e308, 1e-323]], [0.5, 0.5], ["max", "min"])
    assert all(math.isfinite(x) for x in extremes["collective_scores"])
    identical = numeric_topsis([[0, -3, 8]] * 3, [0, 0.4, 0.6], ["max", "min", "max"])
    assert identical["collective_scores"] == [0.5] * 3
    assert identical["ranks"] == [1] * 3
    assert identical["discriminates"] is False
    ignored = numeric_topsis([[1, 2], [4, 2]], [0, 1], ["max", "min"])
    assert ignored["collective_scores"] == [0.5, 0.5]
    assert ignored["discriminates"] is False
    largest = sys.float_info.max
    assert arithmetic_mean([largest] * 3) == largest
    assert arithmetic_mean([5e-324, 5e-324]) == 5e-324


@pytest.mark.parametrize(("matrix", "weights", "directions"), [
    (None, [1], ["max"]), ([[1], None], [1], ["max"]),
    ([[1], [2]], None, ["max"]), ([[1], [2]], [1], None),
    ([], [1], ["max"]), ([[1]], [1], ["max"]), ([[], []], [], []),
    ([[1], [1, 2]], [1], ["max"]), ([[1], [2]], [1, 0], ["max"]),
    ([[1], [2]], [1], []), ([[1], [2]], [0], ["max"]),
    ([[1], [2]], [-0.1], ["max"]), ([[1], [2]], [1.01], ["max"]),
    ([[1], [2]], [float("nan")], ["max"]), ([[1], [2]], [True], ["max"]),
    ([[1], [float("inf")]], [1], ["max"]), ([[1], [2]], [1], ["cost"]),
])
def test_invalid_inputs(matrix, weights, directions):
    with pytest.raises(ValueError):
        numeric_topsis(matrix, weights, directions)


def test_tolerance_ranks_and_identifier_validation():
    result = numeric_topsis([[0], [1], [1 + 1e-13], [2]], [1], ["max"])
    assert result["collective_ranking"] == [3, 2, 1, 0]
    assert result["ranks"] == [4, 2, 2, 1]
    tied = numeric_topsis([[1], [1]], [1], ["max"])
    assert tied["collective_ranking"] == [0, 1]
    assert tied["ranks"] == [1, 1]
    with pytest.raises(ValueError, match="identifiers"):
        numeric_topsis([[1], [2]], [1], ["max"], alternative_ids=["a", "a"], criterion_ids=["c"])


@pytest.mark.parametrize("version", [1, 2])
def test_api_versions_and_evidence_by_id_without_pydecision_topsis(version, monkeypatch):
    import pyDecision.algorithm as algorithms
    import pyDecision.algorithm.topsis as legacy_topsis

    def forbidden(*args, **kwargs):
        pytest.fail("Numeric TOPSIS called pyDecision")

    monkeypatch.setattr(algorithms, "topsis_method", forbidden)
    monkeypatch.setattr(legacy_topsis, "topsis_method", forbidden)
    request = _request(version)
    response = _post("/topsis", request)
    assert response["success"]
    data = response["data"]
    assert [item["alternativeId"] for item in data["rankedAlternatives"]] == ["a", "z"]
    assert [item["score"] for item in data["rankedAlternatives"]] == pytest.approx([0.6, 0.4])
    raw = data["rawOutput"]
    assert raw["collective_matrix"] == [[3, 3], [4, 4]]
    assert raw["numericEvidence"]["base"]["criterionIds"] == ["benefit", "cost"]
    assert bool(data["plotsGraphic"]) is (version == 1)
    facts = _analysis(request, data)["facts"]
    assert facts["idealDistances"]["available"]
    for item in facts["idealDistances"]["items"]:
        official = next(row for row in data["rankedAlternatives"] if row["alternativeId"] == item["alternativeId"])
        assert item["closeness"] == official["score"]
        assert item["technicalRank"] == official["rank"]
    if version == 2:
        assert facts["aggregation"]["method"] == "objective_values"


def test_mixed_v2_and_ties_are_analyzed_without_inventing_experts():
    request = _request(2)
    criterion = request["context"]["criteria"][1]
    criterion["evaluationMode"] = "expert"
    criterion.pop("objectiveValues")
    request["evaluations"] = [
        {"expert": {"id": "e1"}, "payload": {"z": {"cost": 2}, "a": {"cost": 4}}},
        {"expert": {"id": "e2"}, "payload": {"z": {"cost": 4}, "a": {"cost": 4}}},
    ]
    result = _post("/topsis", request)["data"]
    assert result["rawOutput"]["collective_matrix"] == [[3, 3], [4, 4]]
    assert _analysis(request, result)["facts"]["idealDistances"]["available"]
    request = _request(2)
    for criterion in request["context"]["criteria"]:
        criterion["objectiveValues"] = {"z": 3, "a": 3}
    result = _post("/topsis", request)["data"]
    assert [row["rank"] for row in result["rankedAlternatives"]] == [1, 1]
    facts = _analysis(request, result)["facts"]
    assert facts["idealDistances"]["available"]
    assert [row["closeness"] for row in facts["idealDistances"]["items"]] == [0.5, 0.5]
    assert result["rawOutput"]["numericEvidence"]["discriminates"] is False


def test_v1_ordinal_ties_and_filtered_matrix_remain_compatible():
    request = _request(1)
    for evaluation in request["evaluations"]:
        evaluation["payload"]["a"] = deepcopy(evaluation["payload"]["z"])
    result = _post("/topsis", request)["data"]
    assert [row["alternativeId"] for row in result["rankedAlternatives"]] == ["a", "z"]
    assert [row["rank"] for row in result["rankedAlternatives"]] == [1, 2]
    assert result["rawOutput"]["matrix_used"] == [[3, 3], [3, 3]]
    assert _analysis(request, result)["facts"]["idealDistances"]["available"]

    request = _request(1)
    for evaluation in request["evaluations"]:
        for row in evaluation["payload"].values():
            row["cost"] = 5
    result = _post("/topsis", request)["data"]
    assert result["rawOutput"]["matrix_used"] == [[3], [4]]
    facts = _analysis(request, result)["facts"]
    assert facts["idealDistances"]["items"][0]["positiveSquaredContributions"][1]["squaredDistanceContribution"] == 0


def test_v1_exact_ties_have_deterministic_reverse_input_order(monkeypatch):
    monkeypatch.setattr("models.topsis.run.get_plots_graphics_from_matrices", lambda *args, **kwargs: {})
    ids = [f"alt-{i}" for i in range(25)]
    result = run_topsis({"expert": [[1] for _ in ids]}, [1], ["max"],
                        alternative_ids=ids, criterion_ids=["c"])
    assert result["collective_ranking"] == list(reversed(range(25)))
    assert result["ranks"] == list(reversed(range(1, 26)))


@pytest.mark.parametrize("weight", [True, "0.6", -0.1, 1.1, 0])
def test_api_rejects_invalid_weights(weight):
    request = _request(2)
    request["modelParameters"]["weights"] = {"benefit": weight, "cost": 0}
    assert _post("/topsis", request)["success"] is False


def test_v2_extreme_values_keep_analysis_finite():
    request = _request(2)
    request["context"]["criteria"][0]["objectiveValues"] = {"z": -1e308, "a": 1e308}
    result = _post("/topsis", request)["data"]
    facts = _analysis(request, result)["facts"]
    assert facts["criteria"]["items"][0]["relativeFavorability"] == [0, 1]
    assert facts["idealDistances"]["available"]
    json.dumps(facts, allow_nan=False)


def test_v2_near_tie_analysis_respects_shared_rank():
    request = _request(2)
    request["context"]["alternatives"].append({"id": "low", "name": "Low"})
    request["context"]["criteria"][0]["objectiveValues"] = {"z": 1, "a": 1 + 1e-13, "low": 0}
    request["context"]["criteria"][1]["objectiveValues"] = {"z": 3, "a": 3, "low": 3}
    data = _post("/topsis", request)["data"]
    assert [row["rank"] for row in data["rankedAlternatives"]] == [1, 1, 3]
    analysis = _analysis(request, data)
    assert data["rankedAlternatives"][0]["score"] != data["rankedAlternatives"][1]["score"]
    assert "**B** and **A** share first place" in analysis["interpretation"]
    assert "despite different scores" in analysis["interpretation"]
    assert analysis["facts"]["idealDistances"]["available"]


def test_conflicting_evidence_is_rejected_and_unknown_version_is_unavailable():
    request = _request(2)
    data = _post("/topsis", request)["data"]
    changed = deepcopy(data)
    changed["rawOutput"]["numericEvidence"]["base"]["alternativeIds"].reverse()
    with pytest.raises(ValueError, match="identifiers"):
        _analysis(request, changed)
    changed = deepcopy(data)
    changed["rawOutput"]["numericEvidence"]["positiveDistances"][0] += 0.1
    with pytest.raises(ValueError, match="distances"):
        _analysis(request, changed)
    changed = deepcopy(data)
    changed["rawOutput"]["numericEvidence"]["version"] = 999
    assert _analysis(request, changed)["facts"]["idealDistances"]["available"] is False


def test_other_plugin_still_executes():
    result = _post("/borda", BORDA_REQUEST_EXAMPLES["basic_numeric_matrix"]["value"])
    assert result["success"]
    assert len(result["data"]["rankedAlternatives"]) == 3
    assert "numericEvidence" not in result["data"]["rawOutput"]
