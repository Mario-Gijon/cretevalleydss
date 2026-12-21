"""Read-only weight samples with both observed references recalculated."""
from fractions import Fraction
import re

from models.shared_numeric_values import number
from .numeric_contract import MarcosDomainError, VARIANT, numeric_marcos


def weight_samples(payload):
    if not isinstance(payload, dict) or set(payload) != {"evidence", "criterionId"}:
        raise ValueError("MARCOS evidence and criterion are required")
    e, criterion = payload["evidence"], payload["criterionId"]
    if not isinstance(e, dict) or e.get("version") != 1 or e.get("variant") != VARIANT:
        raise ValueError("Versioned MARCOS evidence is required")
    ids, cols, directions, weights = (e.get(k) for k in ("alternativeIds", "criterionIds", "directions", "weights"))
    if (not isinstance(ids, list) or not 2 <= len(ids) <= 64 or not isinstance(cols, list) or not 2 <= len(cols) <= 32
            or any(not isinstance(i, str) or not i or len(i) > 128 for i in ids + cols)
            or len(set(ids)) != len(ids) or len(set(cols)) != len(cols)
            or len(ids) * len(cols) * 102 > 10000 or criterion not in cols
            or not isinstance(weights, list) or len(weights) != len(cols)
            or not isinstance(directions, list) or len(directions) != len(cols)):
        raise ValueError("This MARCOS weight grid exceeds the supported dimensions")
    w = [number(v, "weight") for v in weights]
    if abs(sum(w) - 1) > Fraction(15, 10000):
        raise ValueError("Weights must sum to one within the input tolerance")
    encoded = e.get("exactMatrix")
    if (not isinstance(encoded, list) or len(encoded) != len(ids) or any(
            not isinstance(row, list) or len(row) != len(cols) or any(
                not isinstance(v, str) or len(v) > 2048 or not re.fullmatch(r"-?\d+/[1-9]\d*", v)
                for v in row) for row in encoded)):
        raise ValueError("Invalid exact MARCOS matrix")
    matrix = [[Fraction(v) for v in row] for row in encoded]
    official, _, _, _ = numeric_marcos(matrix, w, directions, ids, cols)
    if official != e:
        raise ValueError("MARCOS evidence does not match the frozen matrix")
    j = cols.index(criterion)
    rest = sum(w) - w[j]
    samples = []
    for value in sorted(set([Fraction(i, 100) for i in range(101)] + [w[j]])):
        if value == w[j]:
            adjusted = w
        elif rest:
            adjusted = [value if k == j else (1-value) * v / rest for k, v in enumerate(w)]
        else:
            # When the selected criterion has all the weight, distribute the
            # remainder equally. This is an explicit DSS sampling convention.
            adjusted = [value if k == j else (1-value) / (len(w)-1) for k in range(len(w))]
        try:
            result, _, scores, _ = numeric_marcos(matrix, adjusted, directions, ids, cols)
            samples.append({"weight": float(value), "status": "valid", "scores": scores, "ranks": result["ranks"]})
        except MarcosDomainError:
            samples.append({"weight": float(value), "status": "undefined", "scores": None, "ranks": None})
    return {"version": 1, "criterionId": criterion, "alternativeIds": ids, "samples": samples}
