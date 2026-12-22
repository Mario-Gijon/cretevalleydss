"""MARCOS report evidence, including exact ties and reference conventions."""
from copy import deepcopy
from fractions import Fraction
from itertools import permutations

from models.marcos.analysis import analyze_issue
from models.marcos.examples import MARCOS_REQUEST_EXAMPLES
from models.marcos.input import marcos_input
from models.marcos.run import calculate_evidence
from models.shared_numeric_values import collective_exact
from schemas.model_requests import GenericModelExecutionRequest


def make_request(matrix, directions, weights):
    req = deepcopy(MARCOS_REQUEST_EXAMPLES["basic_numeric_matrix"]["value"])
    req["context"]["alternatives"] = req["context"]["alternatives"][:len(matrix)]
    req["context"]["criteria"] = req["context"]["criteria"][:len(directions)]
    alternatives = req["context"]["alternatives"]
    criteria = req["context"]["criteria"]
    for c, direction in zip(criteria, directions):
        c["type"] = "benefit" if direction == "max" else "cost"
        c["expressionDomain"]["definition"]["min"] = -10
    req["modelParameters"]["weights"] = {c["id"]: w for c, w in zip(criteria, weights)}
    req["evaluations"] = [{"expert": {"id": "e1", "name": "First"},
                           "payload": {a["id"]: {c["id"]: v for c, v in zip(criteria, row)}
                                       for a, row in zip(alternatives, matrix)}}]
    return req


def saved(req):
    source = marcos_input(GenericModelExecutionRequest.model_validate(req))
    raw = calculate_evidence(collective_exact(source["matrices"]), source["weights"],
                             source["criterion_directions"], source["alternative_ids"], source["criterion_ids"])
    rows = [{"alternativeId": source["alternative_ids"][i], "name": source["alternative_names"][i],
             "rank": raw["marcosRanking"]["ranks"][i], "score": raw["collective_scores"][i]}
            for i in raw["collective_ranking"]]
    return {"rounds": [{"phase": 0, "execution": {"attemptId": "saved", "input": req,
            "result": {"rawOutput": raw, "standardResult": {"rankedAlternatives": rows}}}}]}


def test_tradeoff_uses_exact_weighted_contributions_and_references():
    ctx = saved(make_request([[8, 5], [6, 4], [4, 6]], ["max", "min"], [.6, .4]))
    report = analyze_issue(ctx)
    assert report["facts"]["available"]
    cards = report["facts"]["keyFindings"]
    assert [c["kind"] for c in cards] == ["ideal", "tradeoff", "reference"]
    assert "Supplier A" in cards[1]["text"] and "Supplier B" in cards[1]["text"]
    assert "3/20" in report["interpretation"] and "-2/25" in report["interpretation"]
    assert "17/30" in report["interpretation"]
    assert "different weights" in report["interpretation"]
    chart = report["visualizations"][0]
    assert chart["stacked"] and chart["orientation"] == "horizontal"
    assert chart["data"]["categories"][-2:] == ["Observed ideal", "Observed anti-ideal"]
    assert sum(s["values"][-1] for s in chart["data"]["series"]) == float(Fraction(17, 30))


def test_partial_and_total_ties_are_exact_and_permutation_invariant():
    req = make_request([[2, 1], [1, 2], [0, 0]], ["max", "max"], [.5, .5])
    baseline = analyze_issue(saved(req))
    assert [i["rank"] for i in baseline["facts"]["items"]] == [1, 1, 3]
    assert "Their exact utilities are equal" in baseline["interpretation"]
    assert "continuous extension" in baseline["interpretation"]
    assert baseline["facts"]["keyFindings"][-1]["title"] == "Zero anti-ideal total"
    for rows in permutations(range(3)):
        for cols in permutations(range(2)):
            perm = deepcopy(req)
            perm["context"]["alternatives"] = [req["context"]["alternatives"][i] for i in rows]
            perm["context"]["criteria"] = [req["context"]["criteria"][j] for j in cols]
            actual = analyze_issue(saved(perm))
            assert actual["interpretation"] == baseline["interpretation"]
            assert actual["facts"]["keyFindings"] == baseline["facts"]["keyFindings"]
            assert actual["facts"]["items"] == baseline["facts"]["items"]
    total = analyze_issue(saved(make_request([[1, 0], [0, 1]], ["max", "max"], [.5, .5])))
    assert total["facts"]["status"] == "no-discrimination"
    assert "no preferred option" in total["interpretation"]
    assert "Their exact utilities are equal" in total["interpretation"]


def test_flat_conventions_have_no_filler_or_chart():
    for matrix, defined in (([[3, 4], [3, 4]], True), ([[0, -1], [0, -1]], False)):
        report = analyze_issue(saved(make_request(matrix, ["max", "min"], [.6, .4])))
        assert report["facts"]["scaleDefined"] is defined
        assert report["facts"]["keyFindings"] == []
        assert report["visualizations"] == []
        assert "2/3" in report["interpretation"]
        assert ("neutral convention" in report["interpretation"]) is (not defined)


def test_dominance_does_not_invent_tradeoff_and_inactive_criteria_are_excluded():
    report = analyze_issue(saved(make_request([[8, 4, 2], [6, 5, 9], [4, 6, 3]],
                                             ["max", "min", "max"], [.6, .4, 0])))
    cards = report["facts"]["keyFindings"]
    assert [c["kind"] for c in cards] == ["ideal", "reference"]
    assert "excluded" in report["interpretation"]
    assert len(report["visualizations"][0]["data"]["series"]) == 2


def test_expert_contrast_requires_compatible_recorded_cells():
    req = make_request([[8, 4], [6, 5]], ["max", "min"], [.6, .4])
    second = deepcopy(req["evaluations"][0])
    second["expert"] = {"id": "e2", "name": "Second"}
    second["payload"]["alt-supplier-a"]["crit-quality"] = 6
    req["evaluations"].append(second)
    report = analyze_issue(saved(req))
    assert "First" in report["interpretation"] and "Second" in report["interpretation"]
    assert "recorded ratings for that cell" in report["interpretation"]
    req["evaluations"][1]["expert"]["id"] = "e2"
    req["context"]["criteria"][0]["evaluationMode"] = "objective"
    assert "recorded ratings for that cell" not in analyze_issue(saved(req))["interpretation"]
    req["context"]["criteria"][0].pop("evaluationMode")
    req["evaluations"][1]["expert"]["name"] = ""
    assert "recorded ratings for that cell" not in analyze_issue(saved(req))["interpretation"]


def test_unverified_or_modified_evidence_has_no_findings():
    ctx = saved(make_request([[8, 4], [6, 5]], ["max", "min"], [.6, .4]))
    ctx["rounds"][0]["execution"]["result"]["rawOutput"]["marcosUtilities"]["exactTotals"][0] = "0/1"
    report = analyze_issue(ctx)
    assert not report["facts"]["available"]
    assert report["facts"]["keyFindings"] == []
    assert report["visualizations"] == []
    assert analyze_issue({})["facts"]["keyFindings"] == []


def test_findings_count_tracks_distinct_evidence_and_lower_ties():
    single = analyze_issue(saved(make_request([[8], [4]], ["max"], [1])))
    assert [c["kind"] for c in single["facts"]["keyFindings"]] == ["ideal"]
    tradeoff = analyze_issue(saved(make_request([[8, 4], [6, 3]], ["max", "min"], [.6, .4])))
    assert [c["kind"] for c in tradeoff["facts"]["keyFindings"]] == ["ideal", "tradeoff"]
    lower = analyze_issue(saved(make_request([[9, 9], [5, 4], [4, 5]], ["max", "max"], [.5, .5])))
    assert [i["rank"] for i in lower["facts"]["items"]] == [1, 2, 2]
    assert "share rank 2 with exact utility" in lower["interpretation"]


def test_latest_phase_and_standard_result_must_match():
    ctx = saved(make_request([[8, 4], [6, 5]], ["max", "min"], [.6, .4]))
    later = deepcopy(ctx["rounds"][0])
    later["phase"] = 1
    later["execution"]["attemptId"] = "later"
    ctx["rounds"].append(later)
    assert analyze_issue(ctx)["facts"]["attemptId"] == "later"
    later["execution"]["result"]["standardResult"]["rankedAlternatives"][0]["rank"] = 9
    assert not analyze_issue(ctx)["facts"]["available"]
