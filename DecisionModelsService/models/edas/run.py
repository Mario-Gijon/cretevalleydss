"""Adapt expert matrices to the numeric EDAS contract."""
from fractions import Fraction
import numpy as np
from utils.get_plots_graphics_from_matrices import get_plots_graphics_from_matrices
from .numeric_contract import number, numeric_edas, ratio


def collective_exact(matrices):
    rows = list(matrices.values())
    if not rows or not rows[0] or not rows[0][0] or any(
        len(x) != len(rows[0]) or any(len(r) != len(rows[0][0]) for r in x) for x in rows
    ):
        raise ValueError("EDAS requires equally sized expert matrices")
    return [[sum(number(x[i][j]) for x in rows) / len(rows) for j in range(len(rows[0][0]))]
            for i in range(len(rows[0]))]


def calculate_evidence(exact, weights, criterion_type, alternative_ids, criterion_ids):
    if (len(set(alternative_ids)) != len(alternative_ids) or len(set(criterion_ids)) != len(criterion_ids)
            or len(exact) != len(alternative_ids) or len(weights) != len(criterion_ids)):
        raise ValueError("EDAS requires unique matching alternative and criterion identifiers")
    result = numeric_edas(exact, weights, criterion_type, alternative_ids)
    collective = [[float(v) for v in row] for row in exact]
    # Retain the historical cleaned matrix shape while keeping full criterion
    # evidence for the average-distance calculations.
    retained = [j for j in range(len(weights)) if any(row[j] != exact[0][j] for row in exact[1:])] or list(range(len(weights)))
    evidence = {"version": 1, "alternativeIds": list(alternative_ids), "criterionIds": list(criterion_ids),
                "directions": list(criterion_type), "weights": [float(w) for w in weights],
                "exactMatrix": [[ratio(v) for v in row] for row in exact],
                "exactScores": result.pop("exactScores"), "ranks": result.pop("ranks"),
                "status": result.pop("status"), "leaderIndices": result.pop("leaderIndices"),
                "lastIndices": result.pop("lastIndices")}
    evidence["leaderIds"] = [alternative_ids[i] for i in evidence["leaderIndices"]]
    evidence["lastIds"] = [alternative_ids[i] for i in evidence["lastIndices"]]
    order, scores = result.pop("order"), result.pop("scores")
    return {"collective_matrix": collective, "matrix_used": [[row[j] for j in retained] for row in collective],
            "weights_used": [float(weights[j]) for j in retained], "collective_scores": scores,
            "collective_ranking": order, "a_s": scores, "edasRanking": evidence, "edasDistances": result}


def run_edas(matrices, weights, criterion_type, alternative_ids, criterion_ids):
    exact = collective_exact(matrices)
    result = calculate_evidence(exact, weights, criterion_type, alternative_ids, criterion_ids)
    collective = result["collective_matrix"]
    mats = [np.array(x, dtype=float) for x in matrices.values()]
    if mats and all(np.array_equal(x, np.array(collective)) for x in mats):
        plots = {"expert_points": [[0.0, 0.0] for _ in mats], "collective_point": [0.0, 0.0]}
    elif mats:
        plots = get_plots_graphics_from_matrices(mats, np.array(collective), method="MDS")
    else:
        plots = {}
    return {**result, "plots_graphic": plots}
