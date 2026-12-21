from copy import deepcopy
from fractions import Fraction
from itertools import permutations
import importlib
import json
import math

import pytest

from models.borda.analysis import analyze_issue
from models.borda.evidence import build_borda_evidence, build_legacy_borda_evidence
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
    context["alternatives"] = [{"id": chr(65+i), "name": chr(65+i)} for i in range(len(matrix))]
    domain = {"typeKey": "numericContinuous", "definition": {"min": 0, "max": 10}}
    context["criteria"] = [{"id": f"c{j}", "name": f"Criterion {j}",
                            "type": "benefit" if d == "max" else "cost", "expressionDomain": domain}
                           for j, d in enumerate(directions)]
    request["evaluations"] = [
        {"expert": {"id": f"e{k}", "name": f"Expert {k}"}, "payload": {
            chr(65+i): {f"c{j}": v for j, v in enumerate(row)} for i, row in enumerate(values)}}
        for k, values in enumerate([matrix] if second is None else [matrix, second])]
    return request


def execute(request):
    response = execute_borda(GenericModelExecutionRequest.model_validate(request))
    assert isinstance(response, dict) and response["success"], response
    return response["data"]


def analysis(request, data):
    return analyze_issue({"rounds": [{"phase": 0, "execution": {
        "input": request, "result": {"standardResult": data, "rawOutput": data["rawOutput"]}}}]})


def oracle(matrix, directions):
    # Allocate the occupied positional slots as fractions, independently of the implementation.
    n = len(matrix)
    cols = [j for j in range(len(directions)) if len({r[j] for r in matrix}) > 1] or list(range(len(directions)))
    result = [[] for _ in matrix]
    for j in cols:
        values = sorted({r[j] for r in matrix}, reverse=directions[j] == "max")
        slot = n
        for value in values:
            group = [i for i, row in enumerate(matrix) if row[j] == value]
            points = sum(Fraction(slot-k) for k in range(len(group))) / len(group)
            for i in group:
                result[i].append(points)
            slot -= len(group)
    totals = [sum(row) for row in result]
    return result, totals, [1 + sum(y > x for y in totals) for x in totals]


@pytest.mark.parametrize("matrix,directions", [
    ([[7, 5], [7, 6], [3, 7]], ["max", "min"]),
    ([[9, 4, 4], [7, 2, 7], [4, 9, 9], [2, 6, 2]], ["max", "min", "max"]),
    ([[9, 2], [5, 5], [1, 8]], ["max", "max"]),
    ([[4, 4], [4, 4], [4, 4]], ["min", "max"]),
    ([[8, 4], [5, 4], [1, 4]], ["max", "min"]),
    ([[1], [1], [1], [2]], ["min"]),
    ([[1], [math.nextafter(1, 2)], [2]], ["max"]),
])
def test_permutations_match_fraction_oracle_by_id(matrix, directions):
    points, totals, ranks = oracle(matrix, directions)
    original = request_for(matrix, directions)
    for perm in permutations(range(len(matrix))):
        req = deepcopy(original)
        req["context"]["alternatives"] = [original["context"]["alternatives"][i] for i in perm]
        data = execute(req)
        raw, e = data["rawOutput"], data["rawOutput"]["bordaRanking"]
        assert e["version"] == 2
        for pos, i in enumerate(perm):
            assert e["points"][pos] == list(map(float, points[i]))
            assert e["scores"][pos] == float(totals[i])
            assert e["ranks"][pos] == ranks[i]
        by_id = {r["alternativeId"]: (r["score"], r["rank"]) for r in data["rankedAlternatives"]}
        assert by_id == {chr(65+i): (float(totals[i]), ranks[i]) for i in range(len(matrix))}
        assert analysis(req, data)["facts"]["available"]


def test_partial_criterion_ties_and_competition_ranks():
    req = request_for([[7, 5], [7, 6], [3, 7]], ["max", "min"])
    data = execute(req)
    e = data["rawOutput"]["bordaRanking"]
    assert e["scores"] == [5.5, 4.5, 2]
    assert e["points"] == [[2.5, 3], [2.5, 2], [1, 1]]
    report = analysis(req, data)
    assert "equal points" in report["interpretation"]
    assert len(report["facts"]["keyFindings"]) == 3
    tied = execute(request_for([[9, 2], [5, 5], [1, 8]], ["max", "max"]))
    assert [r["rank"] for r in tied["rankedAlternatives"]] == [1, 1, 1]
    assert tied["rawOutput"]["bordaRanking"]["status"] == "no-discrimination"


def test_expert_averaging_contrast_and_no_cross_domain_comparison():
    req = request_for([[8, 3], [4, 6], [2, 9]], ["max", "min"],
                      [[4, 5], [8, 3], [2, 7]])
    data = execute(req)
    assert data["rawOutput"]["collective_matrix"] == [[6, 4], [6, 4.5], [2, 8]]
    report = analysis(req, data)
    assert "Expert 0" in report["interpretation"] and "Expert 1" in report["interpretation"]
    assert "Criterion 0" in report["interpretation"]
    altered = deepcopy(req)
    altered["evaluations"][0]["payload"]["A"]["c0"] = 9
    assert "submissions differ" not in analysis(altered, data)["interpretation"]


def test_constant_columns_and_all_constant_retention():
    req = request_for([[8, 4], [5, 4], [1, 4]], ["max", "min"])
    e = execute(req)["rawOutput"]["bordaRanking"]
    assert e["retainedCriterionIds"] == ["c0"] and e["scores"] == [3, 2, 1]
    req = request_for([[4, 4], [4, 4], [4, 4]], ["min", "max"])
    data = execute(req)
    assert data["rawOutput"]["bordaRanking"]["retainedCriterionIds"] == ["c0", "c1"]
    assert data["rawOutput"]["collective_scores"] == [4, 4, 4]
    report = analysis(req, data)
    assert "retention rule kept them all" in report["interpretation"]
    assert [c["kind"] for c in report["facts"]["keyFindings"]] == ["position", "retention"]


def test_single_alternative_has_no_discrimination():
    req = request_for([[4, 8]], ["max", "min"])
    data = execute(req)
    assert data["rawOutput"]["bordaRanking"]["status"] == "no-discrimination"
    assert data["rankedAlternatives"][0]["rank"] == 1
    assert data["rankedAlternatives"][0]["score"] == 2
    report = analysis(req, data)
    assert report["facts"]["available"] and len(report["facts"]["keyFindings"]) == 2
    assert report["facts"]["keyFindings"][0]["text"].startswith("Every alternative receives 1 point ")


def test_legacy_and_tampered_evidence_are_not_reinterpreted():
    req = request_for([[7, 5], [7, 6], [3, 7]], ["max", "min"])
    data = execute(req)
    legacy = deepcopy(data)
    raw = legacy["rawOutput"]
    raw["collective_scores"], raw["collective_ranking"] = [6, 4, 2], [0, 1, 2]
    raw["bordaRanking"] = build_legacy_borda_evidence(raw, ["A", "B", "C"], ["c0", "c1"], ["max", "min"])
    for row, score in zip(legacy["rankedAlternatives"], [6, 4, 2]):
        row["score"] = score
    before = deepcopy(legacy)
    report = analysis(req, legacy)
    assert report["facts"]["interpretationFormat"] == "borda-report-v1"
    assert not report["visualizations"] and "row order" in report["interpretation"]
    assert legacy == before
    for field in ("pointsDoubled", "ranks", "scores"):
        bad = deepcopy(data)
        bad["rawOutput"]["bordaRanking"][field][0] = -1
        assert not analysis(req, bad)["facts"]["available"]
    bad = deepcopy(data)
    bad["rankedAlternatives"][0]["score"] = -1
    assert not analysis(req, bad)["facts"]["available"]
    assert build_borda_evidence({}, ["A", "B"], ["c"], ["max"]) is None


def test_duplicate_names_use_ids_and_duplicate_ids_rejected():
    req = request_for([[9, 1], [6, 4], [1, 8]], ["max", "min"])
    req["context"]["alternatives"][1]["name"] = "A"
    data = execute(req)
    assert analysis(req, data)["facts"]["available"]
    assert [(r["alternativeId"], r["score"]) for r in data["rankedAlternatives"]] == [("A", 6), ("B", 4), ("C", 2)]
    req["context"]["alternatives"][1]["id"] = "A"
    response = execute_borda(GenericModelExecutionRequest.model_validate(req))
    assert not isinstance(response, dict) and json.loads(response.body)["success"] is False


def test_markdown_names_escaped_and_findings_plain():
    req = request_for([[9, 1], [6, 4], [1, 8]], ["max", "min"])
    req["context"]["alternatives"][0]["name"] = "A [link](https://bad.test)"
    report = analysis(req, execute(req))
    assert r"\[link\]" in report["interpretation"]
    assert all("**" not in c["text"] for c in report["facts"]["keyFindings"])


@pytest.mark.parametrize("value", [None, float("nan"), float("inf"), float("-inf")])
def test_missing_or_nonfinite_evaluations_do_not_create_evidence(value):
    req = request_for([[9, 1], [6, 4], [1, 8]], ["max", "min"])
    req["evaluations"][0]["payload"]["A"]["c0"] = value
    response = execute_borda(GenericModelExecutionRequest.model_validate(req))
    assert not isinstance(response, dict) and json.loads(response.body)["success"] is False


def test_report_is_deterministic_and_bounds_long_name_lists():
    from models.borda.analysis.report_v2 import names
    assert names([{"name": str(i)} for i in range(5)]) == "0, 1, 2, and 2 others"
    req = request_for([[9, 2], [5, 5], [1, 8]], ["max", "max"])
    data = execute(req)
    first = analysis(req, data)
    assert first == analysis(req, data)
    cards = first["facts"]["keyFindings"]
    assert 1 <= len(cards) <= 3 and len({c["kind"] for c in cards}) == len(cards)


def test_model_and_analysis_routes_preserve_evidence():
    import asyncio
    import httpx
    from core.application import create_application
    req = request_for([[7, 5], [7, 6], [3, 7]], ["max", "min"])
    async def run():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=create_application()), base_url="http://test") as client:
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
    assert report["facts"]["interpretationFormat"] == "borda-report-v2"
    assert len(report["facts"]["keyFindings"]) == 3
    assert report["visualizations"][0]["data"]["values"] == [[2.5, 3], [2.5, 2], [1, 1]]
