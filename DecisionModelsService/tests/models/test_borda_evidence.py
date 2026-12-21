from copy import deepcopy
import importlib

import pytest

from models.borda.analysis import analyze_issue
from models.borda.evidence import build_borda_evidence
from models.borda.examples import BORDA_REQUEST_EXAMPLES
from models.borda.executor import execute_borda
from schemas.model_requests import GenericModelExecutionRequest


@pytest.fixture(autouse=True)
def no_plot(monkeypatch):
    module = importlib.import_module("models.borda.run")
    monkeypatch.setattr(module, "get_plots_graphics_from_matrices", lambda *args, **kwargs: {})


def request_for(matrix, directions, second=None):
    request = deepcopy(BORDA_REQUEST_EXAMPLES["basic_numeric_matrix"]["value"])
    context = request["context"]
    context["alternatives"] = [{"id": chr(65 + i), "name": chr(65 + i)} for i in range(len(matrix))]
    domain = {"typeKey": "numericContinuous", "definition": {"min": 0, "max": 10}}
    context["criteria"] = [{"id": f"c{j}", "name": f"Criterion {j}",
                            "type": "benefit" if d == "max" else "cost", "expressionDomain": domain}
                           for j, d in enumerate(directions)]
    request["evaluations"] = [
        {"expert": {"id": f"e{k}"}, "payload": {
            chr(65 + i): {f"c{j}": v for j, v in enumerate(row)} for i, row in enumerate(values)}}
        for k, values in enumerate([matrix] if second is None else [matrix, second])]
    return request


def execute(request):
    response = execute_borda(GenericModelExecutionRequest.model_validate(request))
    assert isinstance(response, dict) and response["success"], response
    return response["data"]


def analysis(request, data):
    return analyze_issue({"rounds": [{"phase": 0, "execution": {
        "input": request, "result": {"standardResult": data, "rawOutput": data["rawOutput"]}}}]})


def test_strict_mixed_oracle_and_contributions():
    request = request_for([[9, 4, 4], [7, 2, 7], [4, 9, 9], [2, 6, 2]], ["max", "min", "max"])
    data = execute(request)
    raw = data["rawOutput"]
    assert raw["collective_scores"] == [9, 10, 7, 4]
    assert raw["collective_ranking"] == [1, 0, 2, 3]
    assert raw["bordaRanking"]["status"] == "strict"
    assert raw["bordaRanking"]["points"] == [[4, 3, 2], [3, 4, 3], [2, 1, 4], [1, 2, 1]]
    report = analysis(request, data)
    assert report["facts"]["available"]
    assert len(report["facts"]["keyFindings"]) == 3
    assert "A earns more points than B on Criterion 0" in report["facts"]["keyFindings"][0]["text"]
    assert report["visualizations"][0]["data"]["values"] == raw["bordaRanking"]["points"]
    assert "B" in report["interpretation"]


def test_experts_are_averaged_before_positions():
    request = request_for([[8, 3], [4, 6], [2, 9]], ["max", "min"],
                          [[4, 5], [8, 3], [2, 7]])
    data = execute(request)
    assert data["rawOutput"]["collective_matrix"] == [[6, 4], [6, 4.5], [2, 8]]
    assert data["rawOutput"]["bordaRanking"]["status"] == "criterion-ties"
    report = analysis(request, data)
    assert not report["visualizations"]
    assert "row order" in report["interpretation"]


def test_criterion_ties_preserve_provider_order_dependence_without_claims():
    request = request_for([[7, 5], [7, 6], [3, 7]], ["max", "min"])
    data = execute(request)
    assert data["rawOutput"]["collective_scores"] == [6, 4, 2]
    assert "points" not in data["rawOutput"]["bordaRanking"]
    report = analysis(request, data)
    assert not report["visualizations"]
    assert "substantive lead" in report["facts"]["keyFindings"][2]["text"]
    swapped = deepcopy(request)
    swapped["context"]["alternatives"][:2] = reversed(swapped["context"]["alternatives"][:2])
    other = execute(swapped)
    assert other["rawOutput"]["collective_scores"] == [5, 5, 2]
    assert other["rawOutput"]["bordaRanking"]["status"] == "criterion-ties"


def test_constant_columns_and_single_criterion():
    req = request_for([[8, 4], [5, 4], [1, 4]], ["max", "min"])
    data = execute(req)
    assert data["rawOutput"]["bordaRanking"]["retainedCriterionIds"] == ["c0"]
    assert data["rawOutput"]["collective_scores"] == [3, 2, 1]
    req = request_for([[4], [4], [4]], ["min"])
    data = execute(req)
    assert data["rawOutput"]["bordaRanking"]["retainedCriterionIds"] == ["c0"]
    assert data["rawOutput"]["bordaRanking"]["status"] == "criterion-ties"
    assert not analysis(req, data)["visualizations"]


def test_equal_totals_do_not_create_native_shared_ranks():
    req = request_for([[9, 2], [5, 5], [1, 8]], ["max", "max"])
    data = execute(req)
    assert data["rawOutput"]["collective_scores"] == [4, 4, 4]
    assert [r["rank"] for r in data["rankedAlternatives"]] == [1, 2, 3]
    assert data["rawOutput"]["bordaRanking"]["status"] == "shared-points"
    report = analysis(req, data)
    assert "equal totals" in report["interpretation"]
    assert len(report["facts"]["keyFindings"]) == 3


def test_legacy_and_tampered_evidence_are_not_interpreted():
    req = request_for([[9, 1], [6, 4], [1, 8]], ["max", "min"])
    data = execute(req)
    legacy = deepcopy(data)
    del legacy["rawOutput"]["bordaRanking"]
    assert not analysis(req, legacy)["facts"]["available"]
    tampered = deepcopy(data)
    tampered["rawOutput"]["bordaRanking"]["points"][0][0] = 1
    assert not analysis(req, tampered)["facts"]["available"]
    tampered = deepcopy(data)
    tampered["rankedAlternatives"][0]["score"] = -1
    assert not analysis(req, tampered)["facts"]["available"]
    assert build_borda_evidence({}, ["A", "B"], ["c"], ["max"]) is None


def test_markdown_names_are_escaped_and_findings_are_plain_text():
    req = request_for([[9, 1], [6, 4], [1, 8]], ["max", "min"])
    req["context"]["alternatives"][0]["name"] = "A [link](https://bad.test)"
    data = execute(req)
    report = analysis(req, data)
    assert r"\[link\]" in report["interpretation"]
    assert all("**" not in c["text"] for c in report["facts"]["keyFindings"])


def test_synthetic_mixed_oracle_and_explanation():
    req = request_for([[8.8, 4, 4], [7, 2, 9], [4, 8.8, 8], [2, 6, 3]], ["max", "min", "max"])
    for alt, name in zip(req["context"]["alternatives"], ["Somera", "Estación Norte", "Vega Sur", "Mirador"]):
        alt["name"] = name
    for criterion, name in zip(req["context"]["criteria"], ["Reliability", "Cost", "Access"]):
        criterion["name"] = name
    data = execute(req)
    assert data["rawOutput"]["collective_scores"] == [9, 11, 6, 4]
    report = analysis(req, data)
    text = report["interpretation"]
    assert "Estación Norte" in text and "Somera" in text
    assert "Cost" in text and "Access" in text and "Reliability" in text
    assert "raw evaluation gap" in text
    assert "highest total" not in text


def test_model_and_analysis_routes_preserve_evidence():
    import asyncio
    import httpx
    from core.application import create_application
    req = request_for([[9, 4, 4], [7, 2, 7], [4, 9, 9], [2, 6, 2]], ["max", "min", "max"])

    async def run():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=create_application()),
                                     base_url="http://test") as client:
            response = await client.post("/borda", json=req)
            assert response.status_code == 200 and response.json()["success"]
            data = response.json()["data"]
            context = {"issue": {}, "decisionSpace": {}, "participants": {}, "semanticDirectory": {},
                       "rounds": [{"phase": 0, "selectedExecution": {
                           "input": req, "result": {"standardResult": data, "rawOutput": data["rawOutput"]}}}]}
            response = await client.post("/results-analysis/model-issue",
                                         json={"apiModelKey": "borda", "analysisContext": context})
            assert response.status_code == 200 and response.json()["success"]
            return response.json()["data"]

    report = asyncio.run(run())
    assert report["facts"]["status"] == "strict"
    assert len(report["facts"]["keyFindings"]) == 3
    assert len(report["sections"]) == 1


def test_duplicate_names_do_not_verify_inconsistent_standard_rows():
    req = request_for([[9, 1], [6, 4], [1, 8]], ["max", "min"])
    req["context"]["alternatives"][1]["name"] = req["context"]["alternatives"][0]["name"]
    data = execute(req)
    # The historical adapter associates scores by name. Do not repair or
    # reinterpret that result as a verified ID-based ranking.
    assert not analysis(req, data)["facts"]["available"]
