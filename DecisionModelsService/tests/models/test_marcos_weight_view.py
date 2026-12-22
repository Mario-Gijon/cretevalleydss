"""Synthetic report-to-view fixture and read-only MARCOS capability checks."""
from copy import deepcopy
import json
from pathlib import Path

from models.marcos.analysis import analyze_issue
from models.marcos.numeric_contract import numeric_marcos
from models.marcos.sensitivity import weight_samples
from test_marcos_report import make_request, saved

FIXTURE = Path(__file__).resolve().parents[1] / "fixtures" / "marcos_weight_view.json"


def view_fixture():
    context = saved(make_request([[8, 5], [6, 4], [4, 6]], ["max", "min"], [.333, .667]))
    execution = context["rounds"][0]["execution"]
    execution["attemptId"] = "a" * 24
    facts = analyze_issue(context)["facts"]
    evidence = execution["result"]["rawOutput"]["marcosRanking"]
    return {"facts": facts, "samples": {
        c: weight_samples({"evidence": evidence, "criterionId": c})
        for c in evidence["criterionIds"]}}


def test_fixture_matches_verified_python_report_and_exact_samples():
    assert json.loads(FIXTURE.read_text()) == view_fixture()


def test_capability_is_read_only_and_requires_supported_verified_snapshot():
    context = saved(make_request([[1, 2], [2, 1]], ["max", "max"], [1, 0]))
    execution = context["rounds"][0]["execution"]
    assert "weightSensitivity" not in analyze_issue(context)["facts"]
    execution["attemptId"] = "a" * 24
    before = deepcopy(context)
    facts = analyze_issue(context)["facts"]
    assert context == before
    assert facts["analysisCapabilities"] == ["criterionWeightSensitivityV1"]
    assert facts["weightSensitivity"]["transport"] == "marcosWeightsV1"
    evidence = execution["result"]["rawOutput"]["marcosRanking"]
    samples = weight_samples({"evidence": evidence, "criterionId": evidence["criterionIds"][0]})["samples"]
    assert samples[50]["status"] == "valid"
    assert samples[-1]["scores"] == execution["result"]["rawOutput"]["collective_scores"]
    evidence["exactScores"][0] = "1/1"
    assert not analyze_issue(context)["facts"]["available"]


def test_single_criterion_and_single_alternative_do_not_advertise():
    for matrix, directions, weights in [([[8], [4]], ["max"], [1]), ([[8, 5]], ["max", "min"], [.6, .4])]:
        context = saved(make_request(matrix, directions, weights))
        context["rounds"][0]["execution"]["attemptId"] = "a" * 24
        assert "weightSensitivity" not in analyze_issue(context)["facts"]


def test_equal_redistribution_and_zero_anti_ideal_keep_original_semantics():
    matrix = [[2, 0, 1], [0, 2, 2], [1, 1, 0]]
    ids, cols, directions = ["A", "B", "C"], ["x", "y", "z"], ["max"] * 3
    evidence, utility, scores, _ = numeric_marcos(matrix, [1, 0, 0], directions, ids, cols)
    samples = weight_samples({"evidence": evidence, "criterionId": "x"})["samples"]
    _, _, expected, _ = numeric_marcos(matrix, [.5, .25, .25], directions, ids, cols)
    assert samples[50]["scores"] == expected
    assert samples[-1]["scores"] == scores
    evidence, utility, scores, _ = numeric_marcos([[1, 0], [0, 1]], [.5, .5],
                                                  ["max", "max"], ["A", "B"], ["x", "y"])
    assert utility["exactAntiIdealTotal"] == "0/1"
    assert utility["exactKMinus"] == [None, None]
    assert utility["utilityModes"] == ["continuous-extension"] * 2
    assert weight_samples({"evidence": evidence, "criterionId": "x"})["samples"][50]["scores"] == scores


if __name__ == "__main__":
    FIXTURE.parent.mkdir(parents=True, exist_ok=True)
    FIXTURE.write_text(json.dumps(view_fixture(), ensure_ascii=False, separators=(",", ":")) + "\n")
