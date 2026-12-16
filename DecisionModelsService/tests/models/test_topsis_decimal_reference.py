from decimal import Decimal, localcontext

import pytest

from models.topsis.numeric_contract import numeric_input, numeric_topsis


def decimal_reference(matrix, weights, directions):
    with localcontext() as context:
        context.prec = 60
        rows = [[Decimal(str(value)) for value in row] for row in matrix]
        weights = [Decimal(str(weight)) for weight in weights]
        norms = [sum(row[j] ** 2 for row in rows).sqrt() for j in range(len(weights))]
        weighted = [
            [row[j] * weights[j] / norms[j] if norms[j] else Decimal(0)
             for j in range(len(weights))]
            for row in rows
        ]
        best = [(max if direction == "max" else min)(row[j] for row in weighted)
                for j, direction in enumerate(directions)]
        worst = [(min if direction == "max" else max)(row[j] for row in weighted)
                 for j, direction in enumerate(directions)]
        scores = []
        for row in weighted:
            positive = sum((a - b) ** 2 for a, b in zip(row, best)).sqrt()
            negative = sum((a - b) ** 2 for a, b in zip(row, worst)).sqrt()
            scores.append(float(negative / (positive + negative)) if positive + negative else 0.5)
        return [[float(value) for value in row] for row in weighted], scores, best != worst


@pytest.mark.parametrize(("matrix", "weights", "directions"), [
    ([[3, 4], [4, 3], [0, 0]], [0.6, 0.4], ["max", "min"]),
    ([[-3.5, 2.1], [-1.2, 0], [2.25, -4.5]], [0.35, 0.65], ["max", "min"]),
    ([[2, 9, 0], [4, 9, 0], [6, 9, 0]], [0.4, 0.3, 0.3], ["max", "min", "max"]),
    ([[2, -5], [2, -5], [2, -5]], [0.25, 0.75], ["max", "min"]),
    ([[0, 0], [0, 0], [0, 0]], [0.5, 0.5], ["max", "min"]),
    ([[1, 2], [9, 2], [3, 2]], [0, 1], ["max", "min"]),
    ([[2, 0], [2, 0], [1, 0]], [0.5, 0.5], ["max", "min"]),
])
def test_topsis_against_independent_decimal_reference(matrix, weights, directions):
    weighted, scores, discriminates = decimal_reference(matrix, weights, directions)
    result = numeric_topsis(matrix, weights, directions)
    for actual, expected in zip(result["matrix_used"], weighted):
        assert actual == pytest.approx(expected, rel=1e-12, abs=1e-12)
    assert result["collective_scores"] == pytest.approx(scores, rel=1e-12, abs=1e-12)
    assert result["discriminates"] is discriminates
    order = sorted(range(len(scores)), key=lambda index: -scores[index])
    assert result["collective_ranking"] == order
    if not discriminates:
        assert result["ranks"] == [1] * len(scores)
    elif scores[0] == scores[1]:
        assert result["ranks"][:2] == [1, 1]


def test_mixed_matrix_averages_only_expert_preferences():
    context = {
        "alternatives": [{"id": "a"}, {"id": "b"}],
        "criteria": [
            {"id": "area", "evaluationMode": "objective", "objectiveValues": {"a": 100, "b": 350}},
            {"id": "quality", "evaluationMode": "expert",
             "expressionDomain": {"typeKey": "numericContinuous", "definition": {"min": 0, "max": 1}}},
        ],
    }
    evaluations = [
        {"expert": {"id": "one"}, "payload": {"a": {"quality": 0.2}, "b": {"quality": 0.6}}},
        {"expert": {"id": "two"}, "payload": {"a": {"quality": 0.4}, "b": {"quality": 1.0}}},
    ]
    matrix = numeric_input(context, evaluations)["collective_matrix"]
    assert matrix[0] == pytest.approx([100, 0.3])
    assert matrix[1] == pytest.approx([350, 0.8])
