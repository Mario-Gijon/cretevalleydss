"""Adapter for the original VIKOR expert-matrix contract."""
from typing import Any

import numpy as np

from utils.get_plots_graphics_from_matrices import get_plots_graphics_from_matrices
from .numeric_contract import numeric_vikor


def run_vikor(
    matrices: dict[str, list[list[float]]],
    weights: list[float],
    criterion_type: list[str],
    v: float = 0.5,
) -> dict[str, Any]:
    if not matrices:
        raise ValueError('At least one expert matrix is required')
    matrices_np = [np.array(matrix, dtype=float) for matrix in matrices.values()]
    if any(matrix.shape != matrices_np[0].shape or matrix.ndim != 2 or not np.isfinite(matrix).all()
           for matrix in matrices_np):
        raise ValueError('VIKOR expert matrices must be finite and have the same shape')
    collective_matrix = np.mean(matrices_np, axis=0)
    matrix = collective_matrix.tolist()
    result = numeric_vikor(matrix, weights, criterion_type, v)
    # Coincident inputs have a zero-distance projection. MDS otherwise
    # iterates on a zero stress denominator for this case.
    if all(np.array_equal(expert, collective_matrix) for expert in matrices_np):
        plots = {'expert_points': [[0.0, 0.0] for _ in matrices_np], 'collective_point': [0.0, 0.0]}
    else:
        plots = get_plots_graphics_from_matrices(matrices_np, collective_matrix, method='MDS')
    return {'collective_matrix': matrix, 'matrix_used': matrix, **result, 'plots_graphic': plots}
