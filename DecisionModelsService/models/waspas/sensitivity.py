"""Re-evaluate both components for each one-criterion weight sample."""
from fractions import Fraction
import re

from models.shared_numeric_values import number
from .numeric_contract import VARIANT, evaluate, prepare

MAX_CELLS = 10_000


def weight_samples(payload):
    if not isinstance(payload, dict) or set(payload) != {"evidence", "criterionId"}:
        raise ValueError("A WASPAS evidence object and criterion are required")
    e, criterion = payload["evidence"], payload["criterionId"]
    if not isinstance(e, dict) or e.get("version") != 1 or e.get("variant") != VARIANT:
        raise ValueError("Versioned WASPAS evidence is required")
    ids, cols, directions, weights = (e.get(k) for k in ("alternativeIds", "criterionIds", "directions", "weights"))
    if (not isinstance(ids, list) or not 1 <= len(ids) <= 64 or not isinstance(cols, list) or not 2 <= len(cols) <= 32
            or any(not isinstance(i, str) or not i or len(i) > 128 for i in ids + cols)
            or len(set(ids)) != len(ids) or len(set(cols)) != len(cols)
            or len(ids) * len(cols) * 102 > MAX_CELLS or criterion not in cols
            or not isinstance(weights, list) or len(weights) != len(cols)
            or not isinstance(directions, list) or len(directions) != len(cols)):
        raise ValueError("This WASPAS weight grid exceeds the supported dimensions")
    w = [number(v, "weight") for v in weights]
    if any(v < 0 or v > 1 for v in w) or not any(w):
        raise ValueError("Recorded weights must be in [0,1] with a positive weight")
    j = cols.index(criterion)
    rest = sum(w) - w[j]
    if rest <= 0:
        raise ValueError("Other positive weights are required for redistribution")
    encoded = e.get("exactMatrix")
    if (not isinstance(encoded, list) or len(encoded) != len(ids) or any(
            not isinstance(row, list) or len(row) != len(cols) or any(
                not isinstance(v, str) or len(v) > 2048 or not re.fullmatch(r"-?\d+/[1-9]\d*", v)
                for v in row) for row in encoded)):
        raise ValueError("Invalid exact WASPAS matrix")
    prepared = prepare([[Fraction(v) for v in row] for row in encoded], directions, ids, cols)
    official, _, _, _ = evaluate(prepared, w, e.get("lambda"), ids, cols)
    if official != e:
        raise ValueError("WASPAS evidence does not match the frozen matrix")
    samples = []
    for value in sorted(set([Fraction(i, 100) for i in range(101)] + [w[j]])):
        adjusted = w if value == w[j] else [value if k == j else (1-value) * v / rest for k, v in enumerate(w)]
        result, _, scores, _ = evaluate(prepared, adjusted, e["lambda"], ids, cols)
        samples.append({"weight": float(value), "status": "valid", "scores": scores, "ranks": result["ranks"]})
    return {"version": 1, "criterionId": criterion, "alternativeIds": ids, "samples": samples}
