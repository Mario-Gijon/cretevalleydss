"""Aggregate recorded expert evaluations, then apply the DSS WASPAS variant."""
import numpy as np

from models.shared_numeric_values import number
from utils.get_plots_graphics_from_matrices import get_plots_graphics_from_matrices
from .numeric_contract import evaluate, prepare


def collective_weighted(matrices, expert_weights):
    rows = list(matrices.values())
    if not rows or not expert_weights or len(rows) != len(expert_weights):
        raise ValueError("WASPAS expert weights must match the expert matrices")
    n, m = len(rows[0]), len(rows[0][0]) if rows[0] else 0
    w = [number(v, "expert weight") for v in expert_weights]
    if (not n or not m or any(len(x) != n or any(len(row) != m for row in x) for x in rows)
            or any(v < 0 for v in w) or sum(w) <= 0):
        raise ValueError("WASPAS requires matching expert matrices and nonnegative weights")
    total = sum(w)
    return [[sum(number(x[i][j], "matrix value") * weight for x, weight in zip(rows, w)) / total
             for j in range(m)] for i in range(n)]


def calculate_evidence(exact, weights, directions, alternative_ids, criterion_ids, lambda_value):
    prepared = prepare(exact, directions, alternative_ids, criterion_ids)
    ranking, components, scores, order = evaluate(prepared, weights, lambda_value, alternative_ids, criterion_ids)
    collective = [[float(v) for v in row] for row in exact]
    # The previous provider removed constant columns without rescaling their weights.
    retained = components["retainedIndices"]
    return {"collective_matrix": collective, "matrix_used": [[row[j] for j in retained] for row in collective],
            "weights_used": [float(weights[j]) for j in retained], "collective_scores": scores,
            "collective_ranking": order, "wsm_scores": components["wsm"], "wpm_scores": components["wpm"],
            "waspas_scores": scores, "lambda": float(lambda_value), "waspasRanking": ranking,
            "waspasComponents": components}


def run_waspas(matrices, weights, criterion_type, lambda_value, expert_weights, alternative_ids, criterion_ids):
    exact = collective_weighted(matrices, expert_weights)
    result = calculate_evidence(exact, weights, criterion_type, alternative_ids, criterion_ids, lambda_value)
    mats = [np.array(x, dtype=float) for x in matrices.values()]
    collective = np.array(result["collective_matrix"])
    if len(mats) == 1 or all(np.array_equal(x, collective) for x in mats):
        plots = {"expert_points": [[0.0, 0.0] for _ in mats], "collective_point": [0.0, 0.0]}
    else:
        plots = get_plots_graphics_from_matrices(mats, collective, method="MDS")
    return {**result, "expert_weights_used": [float(w) for w in expert_weights], "plots_graphic": plots}
