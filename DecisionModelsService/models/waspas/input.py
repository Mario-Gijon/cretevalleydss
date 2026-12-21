"""Numeric WASPAS input with the recorded expert weights."""
from fractions import Fraction

from models.shared_numeric_matrix import numeric_ranking_input
from models.shared_numeric_values import number


def waspas_input(payload):
    source = numeric_ranking_input(payload, "WASPAS")
    evaluations = payload.evaluations or []
    if evaluations:
        weights = [number(e.get("weight"), "expert weight") for e in evaluations]
        total = sum(weights)
        if any(w < 0 or w > 1 for w in weights) or total <= 0 or abs(total - 1) > Fraction(15, 10000):
            raise ValueError("WASPAS expert weights must be in [0,1] and sum to one")
        weights = [w / total for w in weights]
    else:
        # An objective-only v2 matrix has one synthetic row of evaluations.
        weights = [Fraction(1)]
    lam = number((payload.modelParameters or {}).get("lambda", 0.5), "lambda")
    if not 0 <= lam <= 1:
        raise ValueError("WASPAS lambda must be between zero and one")
    return {**source, "expert_weights": weights, "lambda_value": lam}
