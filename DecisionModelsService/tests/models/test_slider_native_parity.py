"""The bounded slider batch uses the same native calculation as a single run."""
import math

import pytest

from models.topsis.experimental_lab import run_weight_lab
from models.topsis.numeric_contract import numeric_topsis


@pytest.mark.parametrize("matrix,directions", [
    ([[8, 2, 0], [4, 1, 0], [6, 5, 0]], ["max", "min", "max"]),
    ([[1, 0, 3], [1, 0, 3], [0, 1, 2]], ["max", "max", "min"]),
    ([[1, 1], [1, 1], [1, 1]], ["min", "max"]),
    ([[1, 1.00000000000001], [1.00000000000001, 1]], ["max", "max"]),
])
def test_native_batch_matches_individual_runs_for_all_grid_points(matrix, directions):
    count = len(directions)
    weights = [1 / count] * count
    ids = [f"a{i}" for i in range(len(matrix))]
    criteria = [f"c{i}" for i in range(count)]
    evidence = numeric_topsis(matrix, weights, directions, alternative_ids=ids,
                             criterion_ids=criteria)["numericEvidence"]
    vectors = []
    for i in range(101):
        x = i / 100
        remaining = (1 - x) / (count - 1)
        vectors.append({"hash": f"{i:064x}", "weights": [x] + [remaining] * (count - 1)})
    result = run_weight_lab({"evidence": evidence, "rankingMode": "competition", "variants": vectors})
    assert len(result["variants"]) == 101
    for variant, entry in zip(vectors, result["variants"]):
        expected = numeric_topsis(matrix, variant["weights"], directions,
                                  alternative_ids=ids, criterion_ids=criteria)
        assert entry["scores"] == pytest.approx(expected["collective_scores"], abs=1e-15)
        assert entry["ranking"] == expected["collective_ranking"]
        assert entry["ranks"] == expected["ranks"]
        assert entry["discriminates"] is expected["discriminates"]
        assert all(math.isfinite(s) for s in entry["scores"])
