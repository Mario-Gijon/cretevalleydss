import pytest

from models.topsis.analysis.visualizations import _closeness_chart
from models.topsis.analysis.interpretation import _number
from models.topsis.experimental_lab import run_weight_lab
from models.topsis.numeric_contract import numeric_topsis


def test_h1_numeric_fixture_exact_weight_change_and_closeness():
    # The benefit/cost fixture from test_topsis_h1.py, in its input ID order.
    matrix = [[3, 3], [4, 4]]
    directions = ["max", "min"]
    ids = {"alternative_ids": ["z", "a"], "criterion_ids": ["benefit", "cost"]}
    base = numeric_topsis(matrix, [.6, .4], directions, **ids)
    exact = numeric_topsis(matrix, [.8, .2], directions, **ids)
    variant = run_weight_lab({
        "evidence": base["numericEvidence"], "rankingMode": "competition",
        "variants": [{"hash": "a" * 64, "weights": [.8, .2]}],
    })["variants"][0]
    assert base["collective_scores"] == pytest.approx([.4, .6])
    assert variant["scores"] == pytest.approx([.2, .8])
    assert variant["scores"] == pytest.approx(exact["collective_scores"])
    assert variant["ranks"] == exact["ranks"]
    assert variant["ranking"] == exact["collective_ranking"]
    facts = {"result": {"available": True, "items": [
        {"name": "B", "score": base["collective_scores"][1]},
        {"name": "A", "score": base["collective_scores"][0]},
    ]}}
    chart = _closeness_chart(facts)
    assert chart["data"]["categories"] == ["B", "A"]
    assert chart["data"]["series"][0]["values"] == pytest.approx([.6, .4])
    assert _closeness_chart({"result": {"available": False, "items": []}}) is None


def test_small_nonzero_margins_are_not_reported_as_zero():
    assert _number(0.000000001, 8) == "1e-09"
    assert _number(0) == "0"
