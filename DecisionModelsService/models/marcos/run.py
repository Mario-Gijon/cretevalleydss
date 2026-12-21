"""Build the versioned MARCOS result from the collective evaluation."""
import numpy as np

from models.shared_numeric_values import collective_exact
from utils.get_plots_graphics_from_matrices import get_plots_graphics_from_matrices
from .numeric_contract import numeric_marcos


def calculate_evidence(exact, weights, directions, alternative_ids, criterion_ids):
    ranking, utility, scores, order = numeric_marcos(exact, weights, directions, alternative_ids, criterion_ids)
    collective = [[float(v) for v in row] for row in exact]
    retained = utility["retainedIndices"]
    return {"collective_matrix": collective, "matrix_used": [[row[j] for j in retained] for row in collective],
            "weights_used": [float(weights[j]) for j in retained], "collective_scores": scores,
            "collective_ranking": order, "marcosRanking": ranking, "marcosUtilities": utility}


def run_marcos(matrices, weights, criterion_type, alternative_ids, criterion_ids):
    result = calculate_evidence(collective_exact(matrices), weights, criterion_type, alternative_ids, criterion_ids)
    mats = [np.array(x, dtype=float) for x in matrices.values()]
    collective = np.array(result["collective_matrix"])
    # Preserve the legacy projection field without running MDS on identical profiles.
    if len(mats) == 1 or all(np.array_equal(x, collective) for x in mats):
        plots = {"expert_points": [[0.0, 0.0] for _ in mats], "collective_point": [0.0, 0.0]}
    elif any(np.any(np.abs(x) > 1e50) or np.any((np.abs(x) > 0) & (np.abs(x) < 1e-50)) for x in mats):
        # The legacy MDS projection squares distances. Its floating-point
        # scale is unsafe here, even though the exact MARCOS score is valid.
        plots = {"reason": "projection_unavailable"}
    else:
        plots = get_plots_graphics_from_matrices(mats, collective, method="MDS")
        if any(not np.all(np.isfinite(plots[k])) for k in ("expert_points", "collective_point") if k in plots):
            plots = {"reason": "projection_unavailable"}
    return {**result, "plots_graphic": plots}
