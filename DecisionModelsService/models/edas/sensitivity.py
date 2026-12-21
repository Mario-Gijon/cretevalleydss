"""One-criterion EDAS samples from a frozen, versioned native result."""
from fractions import Fraction
import re
from .numeric_contract import EdasDomainError, number, numeric_edas

MAX_CELLS = 10_000


def weight_samples(payload):
    if not isinstance(payload, dict) or set(payload) != {"evidence", "criterionId"}:
        raise ValueError("An EDAS evidence object and criterion are required")
    e, criterion = payload["evidence"], payload["criterionId"]
    if not isinstance(e, dict) or e.get("version") != 1:
        raise ValueError("Versioned EDAS evidence is required")
    ids, cols, directions, weights = (e.get(k) for k in ("alternativeIds", "criterionIds", "directions", "weights"))
    if (not isinstance(ids, list) or not 2 <= len(ids) <= 64 or not isinstance(cols, list) or not 2 <= len(cols) <= 32
            or any(not isinstance(i, str) or not i or len(i) > 128 for i in ids + cols)
            or len(set(ids)) != len(ids) or len(set(cols)) != len(cols)
            or len(ids) * len(cols) * 102 > MAX_CELLS or criterion not in cols
            or not isinstance(weights, list) or len(weights) != len(cols)
            or not isinstance(directions, list) or len(directions) != len(cols)):
        raise ValueError("This EDAS weight grid exceeds the supported dimensions")
    w = [number(v, "weight") for v in weights]
    if abs(sum(w) - 1) > Fraction(1, 10**12):
        raise ValueError("Weights must sum to one")
    j = cols.index(criterion)
    rest = sum(w) - w[j]
    if rest <= 0:
        raise ValueError("Other positive weights are required for redistribution")
    encoded = e.get("exactMatrix")
    if (not isinstance(encoded, list) or len(encoded) != len(ids) or any(
            not isinstance(row, list) or len(row) != len(cols) or any(
                not isinstance(v, str) or len(v) > 512 or not re.fullmatch(r"-?\d+/[1-9]\d*", v)
                for v in row) for row in encoded)):
        raise ValueError("Invalid exact EDAS matrix")
    matrix = [[Fraction(v) for v in row] for row in encoded]
    official = numeric_edas(matrix, w, directions, ids)
    if official["exactScores"] != e.get("exactScores") or official["ranks"] != e.get("ranks") or official["status"] != e.get("status"):
        raise ValueError("EDAS evidence does not match the frozen matrix")
    values = sorted(set([Fraction(i, 100) for i in range(101)] + [w[j]]))
    samples = []
    for value in values:
        adjusted = w if value == w[j] else [value if k == j else (1-value) * v / rest for k, v in enumerate(w)]
        try:
            result = numeric_edas(matrix, adjusted, directions, ids)
            samples.append({"weight": float(value), "status": "valid", "scores": result["scores"], "ranks": result["ranks"]})
        except EdasDomainError:
            samples.append({"weight": float(value), "status": "undefined", "scores": None, "ranks": None})
    return {"version": 1, "criterionId": criterion, "alternativeIds": ids, "samples": samples}
