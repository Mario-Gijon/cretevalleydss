"""Adapter for the original expert-matrix TOPSIS contract."""

from typing import Any

import numpy as np

from utils.get_plots_graphics_from_matrices import get_plots_graphics_from_matrices
from .numeric_contract import arithmetic_mean, finite_number, numeric_topsis


def run_topsis(
    matrices: dict[str, list[list[float]]],
    weights: list[float],
    criterion_type: list[str],
    *, alternative_ids: list[str], criterion_ids: list[str],
) -> dict[str, Any]:
    if not matrices:
        raise ValueError("At least one expert matrix is required")
    rows, columns = len(alternative_ids), len(criterion_ids)
    experts = []
    for matrix in matrices.values():
        if (not isinstance(matrix, list) or len(matrix) != rows
                or any(not isinstance(row, list) or len(row) != columns for row in matrix)):
            raise ValueError("Invalid expert matrix shape")
        experts.append([[finite_number(value, "expert evaluation") for value in row] for row in matrix])
    collective = [[arithmetic_mean([matrix[i][j] for matrix in experts])
                   for j in range(columns)] for i in range(rows)]
    result = numeric_topsis(collective, weights, criterion_type,
                            alternative_ids=alternative_ids, criterion_ids=criterion_ids)

    # The original contract exposes the unweighted, constant-column-filtered
    # matrix and assigns ordinal positions. Stable sorting makes exact ties
    # follow reverse input order, as in the original reversed sort.
    varying = [j for j in range(columns) if any(row[j] != collective[0][j] for row in collective[1:])]
    retained = varying or list(range(columns))
    result["matrix_used"] = [[row[j] for j in retained] for row in collective]
    order = np.argsort(result["collective_scores"], kind="stable")[::-1].tolist()
    ranks = [0] * rows
    for rank, index in enumerate(order, 1):
        ranks[index] = rank
    result["collective_ranking"] = order
    result["ranks"] = ranks
    result["numericEvidence"]["ranking"] = order.copy()
    result["numericEvidence"]["ranks"] = ranks.copy()

    # Keep the existing expert projection when it can be represented safely.
    try:
        plots = get_plots_graphics_from_matrices(experts, collective, method="MDS")
        if any(not np.isfinite(np.asarray(value, dtype=float)).all()
               for key, value in plots.items() if key != "reason"):
            plots = {"reason": "projection_failed"}
    except (ValueError, OverflowError, FloatingPointError):
        plots = {"reason": "projection_failed"}
    result["plots_graphic"] = plots
    return result
