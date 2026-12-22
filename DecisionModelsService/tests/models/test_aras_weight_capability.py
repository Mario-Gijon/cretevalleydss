from copy import deepcopy

from test_aras_analysis import execute, synthetic_request
from models.aras.analysis import analyze_issue


def test_verified_supported_execution_declares_read_only_transport():
    context = execute(synthetic_request([[8, 5], [6, 4], [4, 6]], [.6, .4], ["max", "min"]))
    context["rounds"][0]["execution"]["attemptId"] = "a" * 24
    before = deepcopy(context)
    facts = analyze_issue(context)["facts"]
    assert context == before
    assert facts["analysisCapabilities"] == ["criterionWeightSensitivityV1"]
    assert facts["weightSensitivity"] == {
        "version": 1, "transport": "arasWeightsV1", "metricName": "ARAS utility ratio",
        "metricLabel": "ARAS utility ratio", "preference": "higher", "recordedField": "score", "min": 0, "max": 1}


def test_historical_and_unsupported_snapshots_do_not_advertise():
    context = execute(synthetic_request([[8, 5], [6, 4]], [.6, .4], ["max", "min"]))
    execution = context["rounds"][0]["execution"]
    assert analyze_issue(context)["facts"]["analysisCapabilities"] == []
    execution["attemptId"] = "a" * 24
    del execution["result"]["rawOutput"]["arasRanking"]
    facts = analyze_issue(context)["facts"]
    assert not facts["available"]
    assert "weightSensitivity" not in facts


def test_single_redistributable_weight_and_single_alternative():
    for matrix, weights in [([[8, 5], [6, 4]], [1, 0]), ([[8, 5]], [.6, .4])]:
        context = execute(synthetic_request(matrix, weights, ["max", "min"]))
        context["rounds"][0]["execution"]["attemptId"] = "a" * 24
        facts = analyze_issue(context)["facts"]
        if len(matrix) == 1:
            assert "weightSensitivity" not in facts
        else:
            # Zero-weight criteria can be varied when another weight is positive.
            assert facts["weightSensitivity"]["transport"] == "arasWeightsV1"
