"""Bounded exact WASPAS experiments on a verified frozen execution."""
from fractions import Fraction
import re
from .numeric_contract import VARIANT, evaluate, prepare
from models.shared_numeric_values import number


def calculate_variants(payload):
    if not isinstance(payload, dict) or set(payload) != {"evidence", "variants"}:
        raise ValueError("Invalid experiment")
    e, variants = payload["evidence"], payload["variants"]
    if not isinstance(e, dict) or e.get("version") != 1 or e.get("variant") != VARIANT:
        raise ValueError("Invalid snapshot")
    ids, cols, directions = (e.get(k) for k in ("alternativeIds", "criterionIds", "directions"))
    if (not isinstance(ids, list) or not 1 <= len(ids) <= 64 or not isinstance(cols, list)
            or not 1 <= len(cols) <= 32 or not isinstance(variants, list) or not 1 <= len(variants) <= 909
            or len(ids) * len(cols) * len(variants) > 500000):
        raise ValueError("Experiment exceeds work limit")
    matrix = e.get("exactMatrix")
    if (not isinstance(matrix, list) or len(matrix) != len(ids) or any(
        not isinstance(row, list) or len(row) != len(cols) or any(
            not isinstance(v, str) or len(v) > 2048 or not re.fullmatch(r"-?\d+/[1-9]\d*", v)
            for v in row) for row in matrix)):
        raise ValueError("Invalid matrix")
    prepared = prepare([[Fraction(v) for v in row] for row in matrix], directions, ids, cols)
    official, _, _, _ = evaluate(prepared, e.get("weights"), e.get("lambda"), ids, cols)
    if official != e:
        raise ValueError("Snapshot mismatch")
    results, seen = [], set()
    for variant in variants:
        if not isinstance(variant, dict) or set(variant) != {"hash", "weights", "lambda"}:
            raise ValueError("Invalid variant")
        h, weights, lam = variant["hash"], variant["weights"], variant["lambda"]
        if not isinstance(h, str) or not re.fullmatch(r"[a-f0-9]{64}", h) or h in seen:
            raise ValueError("Invalid variant hash")
        # A recorded vector can predate the unit-sum contract. Preserve it
        # exactly for balance-only experiments; edited vectors must sum to one.
        if (not isinstance(weights, list) or len(weights) != len(cols)
                or (weights != e["weights"] and abs(sum(map(number, weights)) - 1) > Fraction(1, 10**12))):
            raise ValueError("Invalid weights")
        seen.add(h)
        ranking, _, scores, order = evaluate(prepared, weights, lam, ids, cols)
        results.append({"hash": h, "scores": scores, "ranks": ranking["ranks"], "ranking": order,
                        "status": ranking["status"]})
    return {"version": 1, "variants": results}
