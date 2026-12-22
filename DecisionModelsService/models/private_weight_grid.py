"""Bounded batches of canonical weight vectors for frozen numeric evidence."""
from fractions import Fraction
import re
from time import monotonic

from models.shared_numeric_values import number
from models.edas.run import calculate_evidence as edas_evidence
from models.aras.run import calculate_evidence as aras_evidence
from models.marcos.run import calculate_evidence as marcos_evidence
from models.edas.numeric_contract import EdasDomainError
from models.aras.numeric_contract import ArasDomainError
from models.marcos.numeric_contract import MarcosDomainError

# Each adapter uses the same calculation as the corresponding execution route.
ADAPTERS = {
    "edas": (edas_evidence, EdasDomainError, 512, Fraction(1, 10**12)),
    "aras": (aras_evidence, ArasDomainError, 512, Fraction(1, 10**12)),
    "marcos": (marcos_evidence, MarcosDomainError, 2048, Fraction(15, 10000)),
}
MAX_VARIANTS = 32
MAX_CELL_WORK = 320_000
MAX_SECONDS = 6


def calculate_batch(model, payload):
    if model not in ADAPTERS or not isinstance(payload, dict) or set(payload) != {"evidence", "variants"}:
        raise ValueError("A registered model, evidence and variants are required")
    calculate, domain_error, ratio_limit, tolerance = ADAPTERS[model]
    e, variants = payload["evidence"], payload["variants"]
    if not isinstance(e, dict) or e.get("version") != 1:
        raise ValueError("Versioned evidence required")
    ids, cols, directions, weights, encoded = (e.get(k) for k in (
        "alternativeIds", "criterionIds", "directions", "weights", "exactMatrix"))
    if (not isinstance(ids, list) or not 2 <= len(ids) <= 64
            or not isinstance(cols, list) or not 2 <= len(cols) <= 32
            or any(not isinstance(i, str) or not 1 <= len(i) <= 128 for i in ids + cols)
            or len(set(ids)) != len(ids) or len(set(cols)) != len(cols)
            or not isinstance(directions, list) or len(directions) != len(cols)
            or not isinstance(weights, list) or len(weights) != len(cols)
            or not isinstance(encoded, list) or len(encoded) != len(ids)
            or any(not isinstance(row, list) or len(row) != len(cols) or any(
                not isinstance(v, str) or len(v) > ratio_limit or not re.fullmatch(r"-?\d+/[1-9]\d*", v)
                for v in row) for row in encoded)
            or not isinstance(variants, list) or not 1 <= len(variants) <= MAX_VARIANTS
            or len(ids) * len(cols) * len(variants) > MAX_CELL_WORK):
        raise ValueError("Unsupported grid dimensions")
    matrix = [[Fraction(v) for v in row] for row in encoded]
    w = [number(v, "weight") for v in weights]
    if abs(sum(w) - 1) > tolerance:
        raise ValueError("Invalid official weights")
    official = calculate(matrix, w, directions, ids, cols)
    if official[model + "Ranking"] != e:
        raise ValueError("Official evidence does not match the frozen matrix")
    seen, results = set(), []
    deadline = monotonic() + MAX_SECONDS
    for variant in variants:
        if monotonic() >= deadline:
            raise TimeoutError("Grid calculation exceeded its time limit")
        if (not isinstance(variant, dict) or set(variant) != {"hash", "weights"}
                or not isinstance(variant["hash"], str) or not re.fullmatch(r"[a-f0-9]{64}", variant["hash"])
                or variant["hash"] in seen or not isinstance(variant["weights"], list)
                or len(variant["weights"]) != len(cols)):
            raise ValueError("Invalid or duplicate variant")
        seen.add(variant["hash"])
        adjusted = [number(v, "weight") for v in variant["weights"]]
        if (any(v < 0 or v > 1 for v in adjusted) or not any(adjusted)
                or (adjusted != w and abs(sum(adjusted) - 1) > Fraction(1, 10**12))):
            raise ValueError("Invalid effective weights")
        try:
            result = official if adjusted == w else calculate(matrix, adjusted, directions, ids, cols)
            ranking = result[model + "Ranking"]
            results.append({"hash": variant["hash"], "status": "valid",
                "scores": result["collective_scores"], "ranking": result["collective_ranking"],
                "ranks": ranking["ranks"], "discriminates": ranking["status"] != "no-discrimination"})
        except domain_error:
            results.append({"hash": variant["hash"], "status": "undefined"})
    if monotonic() >= deadline:
        raise TimeoutError("Grid calculation exceeded its time limit")
    return {"version": 1, "variants": results}
