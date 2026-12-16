import json

import pytest
from fastapi.responses import JSONResponse

from models.ahp_criteria_weights.definition import MODEL_DEFINITION
from models.ahp_criteria_weights.executor import execute_ahp_criteria_weights
from models.ahp_criteria_weights.run import run_ahp_criteria_weights
from schemas.model_requests import GenericModelExecutionRequest


def request(names, comparisons, other=None):
    criteria = [{"id": name, "name": name.upper()} for name in names]
    payload = {"comparisons": [
        {"criterionId": a, "comparedCriterionId": b, "value": v}
        for a, b, v in comparisons
    ]}
    evaluations = [{"expert": {"id": "one"}, "payload": payload}]
    if other is not None:
        evaluations.append({"expert": {"id": "two"}, "payload": {"comparisons": [
            {"criterionId": a, "comparedCriterionId": b, "value": v}
            for a, b, v in other
        ]}})
    return {
        "modelParameters": {}, "evaluations": evaluations,
        "context": {"criteria": criteria, "structure": {
            "key": "criteriaPairwiseAHP", "stage": "criteriaWeighting",
        }},
    }


def execute(body):
    result = execute_ahp_criteria_weights(GenericModelExecutionRequest.model_validate(body))
    return json.loads(result.body) if isinstance(result, JSONResponse) else result


def test_manifest_capabilities_and_known_consistent_weights():
    assert MODEL_DEFINITION.supports_creator_criteria_weighting
    assert MODEL_DEFINITION.supports_expert_criteria_weighting
    assert MODEL_DEFINITION.evaluation_structure_key == "criteriaPairwiseAHP"
    body = request("abc", [("a", "b", 2), ("a", "c", 6), ("b", "c", 3)])
    result = execute(body)["data"]
    assert result["weightsByCriterion"] == pytest.approx({"a": 0.6, "b": 0.3, "c": 0.1})
    diagnostic = result["collectiveEvaluations"]["expertDiagnosticsByExpert"]["one"]
    assert diagnostic["lambdaMax"] == pytest.approx(3)
    assert diagnostic["consistencyRatio"] == pytest.approx(0, abs=1e-12)
    assert diagnostic["consistencyStatus"] == "consistent"


def test_inconsistent_cycle_and_reverse_orientation():
    # Every row of this cyclic matrix sums to 1 + 3 + 1/3.
    result = execute(request("abc", [("b", "a", 1/3), ("a", "c", 1/3), ("b", "c", 3)]))["data"]
    assert result["weightsByCriterion"] == pytest.approx(dict.fromkeys("abc", 1/3))
    diagnostic = result["collectiveEvaluations"]["expertDiagnosticsByExpert"]["one"]
    assert diagnostic["lambdaMax"] == pytest.approx(13/3)
    assert diagnostic["consistencyRatio"] == pytest.approx((2/3) / 0.58)
    assert diagnostic["consistencyStatus"] == "review"


@pytest.mark.parametrize(("names", "comparisons", "expected"), [
    ("a", [], {"a": 1}),
    ("ab", [("a", "b", 3)], {"a": 0.75, "b": 0.25}),
])
def test_small_matrices(names, comparisons, expected):
    result = execute(request(names, comparisons))["data"]
    assert result["weightsByCriterion"] == pytest.approx(expected)
    assert result["collectiveEvaluations"]["expertDiagnosticsByExpert"]["one"]["consistencyRatio"] is None


def test_published_five_criterion_reference():
    body = request("abcde", [
        ("a", "b", 7), ("a", "c", 4), ("a", "d", 7), ("a", "e", 8),
        ("b", "c", 1/4), ("b", "d", 1), ("b", "e", 3),
        ("c", "d", 4), ("c", "e", 5), ("d", "e", 3),
    ])
    result = execute(body)["data"]
    assert list(result["weightsByCriterion"].values()) == pytest.approx(
        [0.564526, 0.080645, 0.233734, 0.080645, 0.040450], abs=1e-6
    )
    assert result["collectiveEvaluations"]["expertDiagnosticsByExpert"]["one"]["consistencyRatio"] == pytest.approx(0.051191, abs=1e-6)


@pytest.mark.parametrize("comparisons", [
    [], [("a", "b", 0)], [("a", "b", -1)], [("a", "b", float("inf"))],
    [("a", "b", float("nan"))], [("a", "b", 1.5)], [("a", "b", True)],
    [("a", "a", 1)], [("a", "unknown", 1)],
    [("a", "b", 2), ("b", "a", 0.5)],
])
def test_rejects_invalid_comparisons(comparisons):
    assert execute(request("ab", comparisons))["success"] is False


def test_experts_solved_separately_and_aggregated_with_mcc():
    result = execute(request("ab", [("a", "b", 3)], [("a", "b", 1)]))["data"]
    collective = result["collectiveEvaluations"]
    assert collective["aggregation"]["method"] == "mcc"
    assert collective["expertWeightsByExpert"]["one"] == pytest.approx({"a": 0.75, "b": 0.25})
    assert collective["expertWeightsByExpert"]["two"] == pytest.approx({"a": 0.5, "b": 0.5})
    assert sum(result["weightsByCriterion"].values()) == pytest.approx(1)


def test_invalid_structure_and_oversized_matrix():
    body = request("ab", [("a", "b", 2)])
    body["context"]["structure"]["key"] = "alternativePairwiseByCriterion"
    assert execute(body)["success"] is False
    with pytest.raises(ValueError, match="at most"):
        run_ahp_criteria_weights(context={"criteria": [{"id": str(i), "name": str(i)} for i in range(16)]}, evaluations=[])
