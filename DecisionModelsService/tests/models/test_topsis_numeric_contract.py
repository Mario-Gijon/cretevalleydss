import json
import math

import pytest
from fastapi.responses import JSONResponse

from models.topsis.executor import execute_topsis
from models.topsis.numeric_contract import numeric_input, numeric_topsis
from schemas.model_requests import GenericModelExecutionRequest


def test_reference_vector_normalization_and_directions():
    result = numeric_topsis([[3, 4], [4, 3], [0, 0]], [0.6, 0.4], ["max", "min"])
    # Both original column norms are 5. The ideal is (0.48, 0), the worst (0, 0.32).
    expected = [
        0.36 / (0.36 + math.sqrt(0.12**2 + 0.32**2)),
        math.sqrt(0.48**2 + 0.08**2) / (0.24 + math.sqrt(0.48**2 + 0.08**2)),
        0.32 / (0.48 + 0.32),
    ]
    assert result["collective_scores"] == pytest.approx(expected)
    assert result["collective_ranking"] == [1, 0, 2]


def test_constants_zeros_weights_and_ties_are_preserved():
    result = numeric_topsis([[2, 9, 0, 1], [2, 9, 0, 1], [1, 9, 0, 7]],
                            [0.4, 0.3, 0.3, 0], ["max"] * 4)
    assert result["ranks"] == [1, 1, 3]
    assert result["collective_scores"] == pytest.approx([1, 1, 0])
    assert result["matrix_used"][0][1] == pytest.approx(0.3 / math.sqrt(3))
    assert [row[2] for row in result["matrix_used"]] == [0, 0, 0]
    assert all(row[3] == 0 for row in result["matrix_used"])
    identical = numeric_topsis([[0, -3], [0, -3]], [0.5, 0.5], ["max", "min"])
    assert identical["collective_scores"] == [0.5, 0.5]
    assert identical["ranks"] == [1, 1]
    assert identical["discriminates"] is False


def test_negative_decimal_and_large_scale_are_finite():
    result = numeric_topsis([[-1e300, 0.1], [1e300, 0.2]], [0.5, 0.5], ["max", "max"])
    assert result["collective_scores"] == pytest.approx([0, 1])
    assert all(math.isfinite(value) for row in result["matrix_used"] for value in row)


@pytest.mark.parametrize("value", [float("nan"), float("inf"), -float("inf"), True, "1"])
def test_rejects_non_numeric_values(value):
    with pytest.raises(ValueError):
        numeric_topsis([[value], [1]], [1], ["max"])


def test_rejects_invalid_weights_and_directions():
    for weights, directions in [([0], ["max"]), ([-1], ["max"]), ([1], ["other"])]:
        with pytest.raises(ValueError):
            numeric_topsis([[1], [2]], weights, directions)


def test_mixed_aggregation_keeps_objective_values_common():
    context = {
        "issue": {"inputContractVersion": 2},
        "alternatives": [{"id": "a", "name": "A"}, {"id": "b", "name": "B"}],
        "criteria": [
            {"id": "physical", "name": "Area", "type": "benefit", "evaluationMode": "objective",
             "objectiveValues": {"a": 1234.56789, "b": -2}},
            {"id": "judgment", "name": "Access", "type": "cost", "evaluationMode": "expert",
             "expressionDomain": {"typeKey": "numericContinuous", "definition": {"min": 0, "max": 1}}},
        ],
    }
    evaluations = [
        {"expert": {"id": "e1"}, "payload": {"a": {"judgment": 0.2}, "b": {"judgment": 0.8}}},
        {"expert": {"id": "e2"}, "payload": {"a": {"judgment": 0.6}, "b": {"judgment": 0.4}}},
    ]
    assert numeric_input(context, evaluations)["collective_matrix"] == [[1234.56789, 0.4], [-2, 0.6000000000000001]]
    payload = GenericModelExecutionRequest(context=context, evaluations=evaluations,
                                          modelParameters={"weights": {"physical": 0.5, "judgment": 0.5}})
    response = execute_topsis(payload)
    assert not isinstance(response, JSONResponse)
    assert response["data"]["collectiveEvaluations"]["a"]["physical"] == 1234.56789
    evaluations[0]["payload"]["a"]["physical"] = 999
    with pytest.raises(ValueError, match="only expert"):
        numeric_input(context, evaluations)


def test_objective_only_has_no_artificial_experts_and_ties_survive_response():
    payload = GenericModelExecutionRequest(
        context={"issue": {"inputContractVersion": 2},
                 "alternatives": [{"id": "a", "name": "A"}, {"id": "b", "name": "B"}],
                 "criteria": [{"id": "c", "name": "C", "type": "benefit", "evaluationMode": "objective",
                               "objectiveValues": {"a": 0, "b": 0}}]},
        modelParameters={"weights": {"c": 1}}, evaluations=[],
    )
    response = execute_topsis(payload)
    assert not isinstance(response, JSONResponse)
    assert [item["rank"] for item in response["data"]["rankedAlternatives"]] == [1, 1]
    assert [item["score"] for item in response["data"]["rankedAlternatives"]] == [0.5, 0.5]
