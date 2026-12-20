"""Bounded weight experiments using the official numeric TOPSIS calculation."""
import math
import re
from functools import lru_cache

from .numeric_contract import finite_number, normalize_columns, score_normalized

MAX_VARIANTS = 120
MAX_CELLS = 16384
MAX_WORK = 2_000_000


@lru_cache(maxsize=16)
def _normalized_snapshot(alternative_ids, criterion_ids, matrix):
    # IDs and exact values scope reuse to the same numeric snapshot.
    return tuple(tuple(column) for column in normalize_columns(matrix))


def _numbers(values, count, field):
    if not isinstance(values, list) or len(values) != count:
        raise ValueError(f"Invalid {field} dimensions")
    return [finite_number(value, field) for value in values]


def _weights(values, count, *, official=False):
    weights = _numbers(values, count, "weights")
    if (any(w < 0 or w > 1 for w in weights) or not any(weights)
            or (not official and not math.isclose(math.fsum(weights), 1.0, rel_tol=0, abs_tol=1e-12))):
        raise ValueError("Weights must be in [0,1] and variants must sum to one")
    return weights


def _ids(values, field):
    if (not isinstance(values, list) or not values
            or any(not isinstance(v, str) or not v or len(v) > 128 for v in values)
            or len(set(values)) != len(values)):
        raise ValueError(f"Invalid {field}")
    return values


def run_weight_lab(payload, *, materialize=False):
    if not isinstance(payload, dict) or set(payload) != {"evidence", "rankingMode", "variants"}:
        raise ValueError("Invalid lab request fields")
    evidence, mode, variants = payload["evidence"], payload["rankingMode"], payload["variants"]
    if (not isinstance(evidence, dict) or type(evidence.get("version")) is not int
            or evidence.get("version") != 1 or mode not in ("competition", "ordinal")):
        raise ValueError("Unsupported numeric evidence or ranking mode")
    base = evidence.get("base")
    if not isinstance(base, dict):
        raise ValueError("Missing numeric evidence base")
    alternatives = _ids(base.get("alternativeIds"), "alternativeIds")
    criteria = _ids(base.get("criterionIds"), "criterionIds")
    rows, cols = len(alternatives), len(criteria)
    if rows < 2 or rows > 256 or cols > 64 or rows * cols > MAX_CELLS:
        raise ValueError("Numeric evidence exceeds lab dimensions")
    if not isinstance(variants, list) or not 1 <= len(variants) <= MAX_VARIANTS:
        raise ValueError("Invalid variant count")
    if materialize and len(variants) != 1:
        raise ValueError("A scenario requires exactly one variant")
    if rows * cols * len(variants) > MAX_WORK:
        raise ValueError("Lab request exceeds work limit")
    directions = base.get("directions")
    if not isinstance(directions, list) or len(directions) != cols or any(d not in ("min", "max") for d in directions):
        raise ValueError("Invalid criterion directions")
    weights = _weights(base.get("weights"), cols, official=True)
    matrix = base.get("matrix")
    if not isinstance(matrix, list) or len(matrix) != rows:
        raise ValueError("Invalid base matrix")
    matrix = [_numbers(row, cols, "matrix") for row in matrix]
    normalized = _normalized_snapshot(tuple(alternatives), tuple(criteria), tuple(tuple(row) for row in matrix))

    def evaluate(vector):
        result = score_normalized(normalized, vector, directions)
        if mode == "ordinal":
            order = sorted(range(rows), key=lambda i: (result["scores"][i], i), reverse=True)
            ranks = [0] * rows
            for rank, index in enumerate(order, 1):
                ranks[index] = rank
            result["ranking"], result["ranks"] = order, ranks
        return result

    # A stale or inconsistent snapshot must never be used for a new run.
    original = evaluate(weights)
    def close(a, b):
        if isinstance(a, list) and isinstance(b, list):
            return len(a) == len(b) and all(close(x, y) for x, y in zip(a, b))
        return isinstance(a, (int, float)) and isinstance(b, (int, float)) and math.isclose(a, b, rel_tol=1e-12, abs_tol=1e-15)
    for field in ("weightedMatrix", "positiveIdeal", "negativeIdeal", "positiveDistances",
                  "negativeDistances", "scores", "ranking", "ranks"):
        if not close(evidence.get(field), original[field]):
            raise ValueError(f"Numeric evidence conflicts with {field}")
    if evidence.get("discriminates") is not original["discriminates"]:
        raise ValueError("Numeric evidence conflicts with discrimination")

    seen, requests = set(), []
    for variant in variants:
        if not isinstance(variant, dict) or set(variant) != {"hash", "weights"}:
            raise ValueError("Invalid variant fields")
        key = variant["hash"]
        if not isinstance(key, str) or not re.fullmatch(r"[a-f0-9]{64}", key) or key in seen:
            raise ValueError("Invalid or duplicate variant hash")
        seen.add(key)
        requests.append((key, _weights(variant["weights"], cols)))
    results = []
    for key, vector in requests:
        result = evaluate(vector)
        if materialize:
            # Preserve the official TOPSIS output contracts, including the
            # intermediate evidence consumed by model analysis.
            raw_base = {"alternativeIds": alternatives, "criterionIds": criteria,
                        "directions": directions, "weights": vector, "matrix": matrix}
            evidence_out = {"version": 1, "base": raw_base, **result}
            matrix_used = result["weightedMatrix"]
            if mode == "ordinal":
                varying = [j for j in range(cols) if any(row[j] != matrix[0][j] for row in matrix[1:])]
                retained = varying or list(range(cols))
                matrix_used = [[row[j] for j in retained] for row in matrix]
            return {"version": 1, "hash": key, "rawOutput": {
                "collective_matrix": matrix, "matrix_used": matrix_used,
                "collective_scores": result["scores"], "collective_ranking": result["ranking"],
                "ranks": result["ranks"], "discriminates": result["discriminates"],
                "numericEvidence": evidence_out,
            }}
        results.append({"hash": key, **{field: result[field] for field in
                        ("scores", "ranking", "ranks", "discriminates")}})
    return {"version": 1, "variants": results}
