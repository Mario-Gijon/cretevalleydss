"""ARAS explanations use verified synthetic DMS executions only."""
from copy import deepcopy
from fractions import Fraction

import pytest

from models.aras.analysis import analyze_issue
from models.aras.examples import ARAS_REQUEST_EXAMPLES
from models.aras.executor import execute_aras
from schemas.model_requests import GenericModelExecutionRequest


def synthetic_request(matrix, weights, directions):
    request = deepcopy(ARAS_REQUEST_EXAMPLES["basic_numeric_matrix"]["value"])
    context = request["context"]
    context["issue"]["inputContractVersion"] = 2
    context["alternatives"] = [{"id": f"a{i}", "name": f"Option {i}"} for i in range(len(matrix))]
    domain = context["criteria"][0]["expressionDomain"]
    context["criteria"] = [
        {"id": f"c{j}", "name": f"Criterion {j}", "type": "benefit" if d == "max" else "cost",
         "expressionDomain": deepcopy(domain), "evaluationMode": "objective",
         "objectiveValues": {f"a{i}": row[j] for i, row in enumerate(matrix)}}
        for j, d in enumerate(directions)
    ]
    request["modelParameters"]["weights"] = {f"c{j}": w for j, w in enumerate(weights)}
    request["evaluations"] = []
    return request


def execute(request):
    response = execute_aras(GenericModelExecutionRequest.model_validate(request))
    assert response["success"], response
    data = response["data"]
    return {"rounds": [{"phase": 0, "execution": {"attemptId": "synthetic", "input": request,
            "result": {"standardResult": data, "rawOutput": data["rawOutput"]}}}]}


def test_weighted_comparison_and_observed_ideal():
    context = execute(synthetic_request([[8, 5], [6, 4], [4, 6]], [.6, .4], ["max", "min"]))
    before = deepcopy(context)
    report = analyze_issue(context)
    assert context == before
    facts = report["facts"]
    assert facts["available"] and facts["keyFindingsVersion"] == 1
    assert [c["kind"] for c in facts["keyFindings"]] == ["advantage", "tradeoff", "ideal"]
    assert [i["id"] for i in facts["items"]] == ["a0", "a1", "a2"]
    assert facts["items"][0]["score"] == float(Fraction(12, 13))
    assert "Criterion 0" in facts["keyFindings"][0]["text"]
    assert "Criterion 1" in facts["keyFindings"][1]["text"]
    assert "need not be a feasible alternative" in report["interpretation"]
    assert "not a probability" in report["interpretation"]
    chart = report["visualizations"][0]["data"]
    assert chart["categories"][-1] == "Observed ideal"
    assert sum(s["values"][-1] for s in chart["series"]) == pytest.approx(.3)
    assert all("**" not in c["text"] for c in facts["keyFindings"])


@pytest.mark.parametrize("matrix,weights,directions,defined", [
    ([[0, -1], [0, -1]], [.5, .5], ["max", "min"], False),
    ([[3, 4], [3, 4]], [.5, .5], ["max", "min"], True),
    ([[1, 0], [1, 2]], [1, 0], ["max", "min"], True),
])
def test_flat_and_zero_weights(matrix, weights, directions, defined):
    # The example domain permits nonnegative ratings. Use a negative domain for the flat case.
    request = synthetic_request(matrix, weights, directions)
    for criterion in request["context"]["criteria"]:
        criterion["expressionDomain"]["definition"]["min"] = -10
    report = analyze_issue(execute(request))
    assert report["facts"]["status"] == "no-discrimination"
    assert report["facts"]["scaleDefined"] is defined
    assert len(report["facts"]["keyFindings"]) == 1
    assert not report["visualizations"]
    assert all(i["rank"] == 1 for i in report["facts"]["items"])
    if not defined:
        assert "no defined utility ratio" in report["interpretation"]


def test_equal_utility_and_shared_lead():
    equal = analyze_issue(execute(synthetic_request([[2, 1], [1, 2]], [.5, .5], ["max", "max"])))
    assert equal["facts"]["status"] == "no-discrimination"
    assert [c["kind"] for c in equal["facts"]["keyFindings"]] == ["balance", "variation", "ideal"]
    shared = analyze_issue(execute(synthetic_request([[2, 1], [1, 2], [1, 1]], [.5, .5], ["max", "max"])))
    assert shared["facts"]["status"] == "shared-lead"
    assert [i["rank"] for i in shared["facts"]["items"]] == [1, 1, 3]
    assert shared["facts"]["keyFindings"][0]["kind"] == "lead"
    assert "share the highest" in shared["interpretation"]


def test_single_alternative_has_no_findings():
    report = analyze_issue(execute(synthetic_request([[4, 3]], [.5, .5], ["max", "min"])))
    assert report["facts"]["keyFindings"] == []
    assert "Only one alternative" in report["interpretation"]
    assert not report["visualizations"]


@pytest.mark.parametrize("damage", ["historical", "score", "rank", "shape", "version"])
def test_unverified_evidence_has_no_findings_or_charts(damage):
    context = execute(synthetic_request([[8, 5], [6, 4]], [.6, .4], ["max", "min"]))
    result = context["rounds"][0]["execution"]["result"]
    if damage == "historical":
        del result["rawOutput"]["arasRanking"]
    elif damage == "score":
        result["rawOutput"]["arasRanking"]["exactScores"][0] = "1/3"
    elif damage == "rank":
        result["standardResult"]["rankedAlternatives"][0]["rank"] = 99
    elif damage == "shape":
        result["rawOutput"] = []
    else:
        result["rawOutput"]["arasRanking"]["version"] = True
    report = analyze_issue(context)
    assert not report["facts"]["available"]
    assert report["facts"]["keyFindings"] == []
    assert not report["visualizations"]
    assert "recorded ranking remains available" in report["interpretation"]


def test_expert_contrast_requires_verified_identified_evaluations():
    request = deepcopy(ARAS_REQUEST_EXAMPLES["basic_numeric_matrix"]["value"])
    report = analyze_issue(execute(request))
    assert "recorded evaluations differ" in report["interpretation"]
    context = execute(request)
    context["rounds"][0]["execution"]["result"]["rawOutput"]["collective_scores"][0] = -1
    assert "recorded evaluations differ" not in analyze_issue(context)["interpretation"]
    request["evaluations"][1]["expert"]["name"] = ""
    report = analyze_issue(execute(request))
    assert "recorded evaluations differ" not in report["interpretation"]
