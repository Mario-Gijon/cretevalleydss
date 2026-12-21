from copy import deepcopy
from fractions import Fraction

import pytest

from models.vikor.experimental_lab import run_slider_grid, run_weight_strategy
from tests.api.test_vikor_strategy_lab import snapshot


def test_combined_weights_recompute_native_flows_and_compromise():
    payload = snapshot([[10, 10, 10], [4, 2, 4], [0, 0, 0]],
                       [.325, .35, .325], ["max", "min", "max"])
    payload.update(v=.85, weights=[.2, .7, .1])
    before = deepcopy(payload["evidence"])
    raw = run_weight_strategy(payload)["rawOutput"]
    assert dict(raw["flow_s"]) == {1: .7, 2: .32, 3: .3}
    assert dict(raw["flow_r"]) == {1: .7, 2: .14, 3: .2}
    assert dict(raw["flow_q"]) == pytest.approx({1: 1, 2: 17 / 400, 3: 9 / 560})
    assert raw["vikorRanking"]["leaderIds"] == ["a2"]
    assert [int(r[0]) for r in raw["solution"]] == [3, 2]
    assert raw["weights_used"] == [.2, .7, .1]
    assert payload["evidence"] == before


def test_grid_is_exact_native_at_each_vector_and_does_not_change_source():
    payload = snapshot()
    before = deepcopy(payload["evidence"])
    variants = [{"x": x, "v": .5, "weights": w} for x, w in [
        (0, [.5, 0, .5]), (.35, [.325, .35, .325]), (.5, [.25, .5, .25]), (1, [0, 1, 0])]]
    grid = run_slider_grid({"evidence": payload["evidence"], "variants": variants})
    for sample, variant in zip(grid["samples"], variants):
        raw = run_weight_strategy({**payload, "v": variant["v"], "weights": variant["weights"]})["rawOutput"]
        assert sample["scores"] == raw["collective_scores"]
        assert sample["ranks"] == raw["vikorRanking"]["ranks"]
        assert sample["q"] == [dict(raw["flow_q"])[i + 1] for i in range(3)]
    assert payload["evidence"] == before


@pytest.mark.parametrize("changes", [
    {"weights": [.2, .7]}, {"weights": [.2, .7, .2]},
    {"weights": [0, 0, 0]}, {"weights": [.2, -.1, .9]},
    {"weights": [.2, .7, .1], "scores": [1, 0, 0]},
    {"weights": [.2, .7, .1], "v": 1.1},
])
def test_invalid_or_client_scored_requests_are_rejected(changes):
    payload = {**snapshot(), "weights": [.2, .7, .1], **changes}
    with pytest.raises(ValueError):
        run_weight_strategy(payload)


def test_grid_rejects_tampered_snapshot_and_overlarge_batch():
    payload = snapshot()
    variants = [{"x": 0, "v": .5, "weights": [.325, .35, .325]}]
    payload["evidence"]["base"]["matrix"][0][0] += 1
    with pytest.raises(ValueError):
        run_slider_grid({"evidence": payload["evidence"], "variants": variants})
    with pytest.raises(ValueError):
        run_slider_grid({"evidence": snapshot()["evidence"], "variants": variants * 102})
