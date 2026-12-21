"""Weight samples agree with an independent rational reference."""
from fractions import Fraction as F

import pytest

from models.vikor.experimental_lab import run_weight_sensitivity
from tests.api.test_vikor_strategy_lab import snapshot
from tests.models.test_vikor_reference import reference


def test_recomputed_shortfalls_at_each_weight():
    matrix = [[10, 10, 10], [4, 2, 4], [0, 0, 0]]
    directions = ["max", "min", "max"]
    weights = [F(13, 40), F(7, 20), F(13, 40)]
    evidence = snapshot(matrix, [float(w) for w in weights], directions)["evidence"]
    result = run_weight_sensitivity({"evidence": evidence, "criterionId": "c1"})
    assert result["v"] == .5
    for sample in result["samples"]:
        w = F(str(sample["weight"]))
        redistributed = [(1-w) / 2, w, (1-w) / 2]
        expected = reference(matrix, redistributed, directions, F(1, 2))
        if expected["status"] == "ok":
            assert sample["scores"] == pytest.approx([float(q) for q in expected["q"]])
    at = {s["weight"]: s["scores"] for s in result["samples"]}
    assert max(abs(a-b) for a,b in zip(at[0], at[1])) > .3
