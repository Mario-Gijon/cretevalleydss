from copy import deepcopy
from fractions import Fraction
from time import perf_counter

import pytest

from models.private_weight_grid import ADAPTERS, calculate_batch


@pytest.mark.parametrize("model", ["edas", "aras", "marcos"])
def test_batch_matches_native_execution_and_preserves_official_ties(model):
    calculate = ADAPTERS[model][0]
    matrix = [[Fraction(8), Fraction(5)], [Fraction(8), Fraction(5)], [Fraction(4), Fraction(6)]]
    ids, cols, directions = ["A", "B", "C"], ["x", "y"], ["max", "min"]
    evidence = calculate(matrix, [0.613, 0.387], directions, ids, cols)[model + "Ranking"]
    variants = [{"hash": "a" * 64, "weights": [0.613, 0.387]},
                {"hash": "b" * 64, "weights": [0.01, 0.99]},
                {"hash": "c" * 64, "weights": [1, 0]}]
    response = calculate_batch(model, {"evidence": evidence, "variants": variants})
    for sample, variant in zip(response["variants"], variants):
        direct = calculate(matrix, variant["weights"], directions, ids, cols)
        assert sample["scores"] == direct["collective_scores"]
        assert sample["ranking"] == direct["collective_ranking"]
        assert sample["ranks"] == direct[model + "Ranking"]["ranks"]
        assert sample["ranks"][0] == sample["ranks"][1]
    altered = deepcopy(evidence)
    altered["ranks"][0] = 3
    with pytest.raises(ValueError):
        calculate_batch(model, {"evidence": altered, "variants": variants})
    with pytest.raises(ValueError):
        calculate_batch(model, {"evidence": evidence, "variants": variants * 11})
    with pytest.raises(ValueError):
        calculate_batch(model, {"evidence": evidence, "variants": [variants[0], variants[0]]})


@pytest.mark.parametrize("model", ["edas", "aras", "marcos"])
def test_domain_gaps_are_not_filled_and_inactive_columns_can_be_valid(model):
    calculate = ADAPTERS[model][0]
    matrix = [[Fraction(1), Fraction(-2)], [Fraction(3), Fraction(1)]]
    ids, cols, directions = ["A", "B"], ["x", "y"], ["max", "min"]
    evidence = calculate(matrix, [1, 0], directions, ids, cols)[model + "Ranking"]
    samples = calculate_batch(model, {"evidence": evidence, "variants": [
        {"hash": "a" * 64, "weights": [1, 0]}, {"hash": "b" * 64, "weights": [.5, .5]}]})["variants"]
    assert samples[0]["status"] == "valid"
    assert samples[1] == {"hash": "b" * 64, "status": "undefined"}


def test_marcos_recorded_tolerance_and_exact_edited_vector():
    calculate = ADAPTERS["marcos"][0]
    matrix = [[Fraction(1), Fraction(0)], [Fraction(0), Fraction(1)]]
    e = calculate(matrix, [.6, .4008], ["max", "max"], ["A", "B"], ["x", "y"])["marcosRanking"]
    result = calculate_batch("marcos", {"evidence": e, "variants": [
        {"hash": "a" * 64, "weights": [.6, .4008]}, {"hash": "b" * 64, "weights": [.5, .5]}]})
    assert result["variants"][0]["scores"] == calculate(
        matrix, [.6, .4008], ["max", "max"], ["A", "B"], ["x", "y"])["collective_scores"]
    with pytest.raises(ValueError):
        calculate_batch("marcos", {"evidence": e, "variants": [{"hash": "a" * 64, "weights": [.6, .4007]}]})
