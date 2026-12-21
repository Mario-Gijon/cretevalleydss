from copy import deepcopy
from time import perf_counter
import pytest
from models.waspas.experiments import calculate_variants
from models.waspas.numeric_contract import prepare, evaluate
from models.waspas.sensitivity import weight_samples


def evidence():
    return evaluate(prepare([[6, 2, 3], [8, 7, 5], [2, 9, 9], [5, 5, 9]],
        ["max", "min", "max"], list("ABCD"), list("xyz")), [.45, .35, .2], .5, list("ABCD"), list("xyz"))[0]


def test_native_experiments_endpoints_vectors_and_frozen_snapshot():
    e = evidence()
    before = deepcopy(e)
    variants = [{"hash": str(i)*64, "weights": w, "lambda": l}
        for i, w, l in [(0, [.45,.35,.2], 0), (1, [.45,.35,.2], .5),
                         (2, [.45,.35,.2], 1), (3, [0,0,1], .5)]]
    start = perf_counter()
    rows = calculate_variants({"evidence": e, "variants": variants})["variants"]
    assert perf_counter() >= start
    assert [r["ranking"][0] for r in rows[:3]] == [3,0,0]
    assert rows[1]["scores"] == pytest.approx([1.6269779729,1.5983237338,1.1743491775,1.6199584725])
    assert rows[1]["scores"] == [float(v) for v in e["scoreDecimals"]]
    assert e == before
    bad = deepcopy(e); bad["lambda"] = 2
    with pytest.raises(ValueError):
        calculate_variants({"evidence": bad, "variants": variants})
    with pytest.raises(ValueError):
        calculate_variants({"evidence": e, "variants": [variants[0], variants[0]]})


def test_balance_preserves_a_recorded_nonunit_vector():
    ids, cols = list("ABCD"), list("xyz")
    p = prepare([[6, 2, 3], [8, 7, 5], [2, 9, 9], [5, 5, 9]], ["max", "min", "max"], ids, cols)
    e = evaluate(p, [.3, .2, .1], .5, ids, cols)[0]
    v = {"hash": "a" * 64, "weights": [.3, .2, .1], "lambda": 1}
    row = calculate_variants({"evidence": e, "variants": [v]})["variants"][0]
    assert row["scores"] == evaluate(p, v["weights"], 1, ids, cols)[2]
    with pytest.raises(ValueError):
        calculate_variants({"evidence": e, "variants": [{**v, "weights": [.2, .2, .1]}]})
    samples = weight_samples({"evidence": e, "criterionId": "x"})["samples"]
    assert next(s for s in samples if s["weight"] == .3)["scores"] == evaluate(p, [.3, .2, .1], .5, ids, cols)[2]
    assert next(s for s in samples if s["weight"] == 1)["scores"] == evaluate(p, [1, 0, 0], .5, ids, cols)[2]


def test_single_alternative_weight_samples_are_neutral():
    p = prepare([[2, 4]], ["max", "min"], ["A"], ["x", "y"])
    e = evaluate(p, [.4, .6], .5, ["A"], ["x", "y"])[0]
    samples = weight_samples({"evidence": e, "criterionId": "x"})["samples"]
    assert len(samples) == 101
    assert all(s["scores"] == [1] and s["ranks"] == [1] for s in samples)
