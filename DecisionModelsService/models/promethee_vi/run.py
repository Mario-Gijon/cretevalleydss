"""Build the versioned numeric PROMETHEE reference result."""
import numpy as np

from models.shared_numeric_values import collective_exact
from utils.get_plots_graphics_from_matrices import get_plots_graphics_from_matrices
from .numeric_contract import numeric_promethee


def calculate_evidence(source, include_plots=True):
    exact = collective_exact(source["matrices"])
    ranking, flows = numeric_promethee(exact, source["q"], source["p"], source["s"], source["f"],
        source["lower"], source["upper"], source["iterations"], source["alternative_ids"], source["criterion_ids"])
    collective = [[float(v) for v in row] for row in exact]
    def rows(scores):
        if scores is None:
            return None
        from .numeric_contract import rank_scores
        order, _ = rank_scores(scores, source["alternative_ids"])
        return [[i+1, scores[i]] for i in order]
    base = {"collective_matrix": collective, "matrix_used": collective,
            "prometheeViRanking": ranking, "prometheeViFlows": flows,
            "minus_ranking": rows(flows["pathSamples"][0]["scores"]),
            "favorable_ranking": rows(ranking["scores"]),
            "plus_ranking": rows(flows["pathSamples"][-1]["scores"])}
    if not include_plots:
        return base
    matrices = [np.array(x, dtype=float) for x in source["matrices"].values()]
    center = np.array(collective)
    if len(matrices) == 1 or all(np.array_equal(x, center) for x in matrices):
        plots = {"expert_points": [[0.0, 0.0] for _ in matrices], "collective_point": [0.0, 0.0]}
    elif any(np.any(np.abs(x) > 1e50) or np.any((np.abs(x) > 0) & (np.abs(x) < 1e-50)) for x in matrices):
        plots = {"reason": "projection_unavailable"}
    else:
        plots = get_plots_graphics_from_matrices(matrices, center, method="MDS")
        if any(not np.all(np.isfinite(plots[k])) for k in ("expert_points", "collective_point") if k in plots):
            plots = {"reason": "projection_unavailable"}
    return {**base, "plots_graphic": plots}
