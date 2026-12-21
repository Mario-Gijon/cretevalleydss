"""Build the versioned ARAS result from equally weighted expert matrices."""
from models.shared_numeric_values import collective_exact
from .numeric_contract import numeric_aras


def calculate_evidence(exact, weights, directions, alternative_ids, criterion_ids):
    ranking, utility, scores, order = numeric_aras(exact, weights, directions, alternative_ids, criterion_ids)
    ranking["leaderIds"] = [alternative_ids[i] for i in ranking["leaderIndices"]]
    ranking["lastIds"] = [alternative_ids[i] for i in ranking["lastIndices"]]
    collective = [[float(v) for v in row] for row in exact]
    retained = utility["retainedIndices"]
    return {"collective_matrix": collective,
            "matrix_used": [[row[j] for j in retained] for row in collective],
            "weights_used": [float(weights[j]) for j in retained],
            "collective_scores": scores, "collective_ranking": order,
            "arasRanking": ranking, "arasUtilities": utility}


def run_aras(matrices, weights, criterion_type, alternative_ids, criterion_ids):
    return calculate_evidence(collective_exact(matrices), weights, criterion_type, alternative_ids, criterion_ids)
