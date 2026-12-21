"""VIKOR strategy experiments on a verified official numeric snapshot."""
from typing import Annotated, Literal
from fractions import Fraction

from pydantic import BaseModel, ConfigDict, Field, FiniteFloat

from .numeric_contract import numeric_vikor, prepare_vikor, evaluate_vikor


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


Identifier = Annotated[str, Field(min_length=1, max_length=128)]
Vector = Annotated[list[FiniteFloat], Field(min_length=1, max_length=64)]


class Base(Contract):
    alternativeIds: Annotated[list[Identifier], Field(min_length=2, max_length=256)]
    criterionIds: Annotated[list[Identifier], Field(min_length=1, max_length=64)]
    directions: Annotated[list[Literal["min", "max"]], Field(min_length=1, max_length=64)]
    weights: Vector
    matrix: Annotated[list[Vector], Field(min_length=2, max_length=256)]


class Evidence(Contract):
    version: Literal[1]
    base: Base
    official: dict
    source: dict


class Request(Contract):
    evidence: Evidence
    hash: Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]
    v: Annotated[FiniteFloat, Field(ge=0, le=1)]


class WeightRequest(Contract):
    evidence: Evidence
    criterionId: Identifier


class WeightStrategyRequest(Request):
    weights: Vector


class GridVariant(Contract):
    x: Annotated[FiniteFloat, Field(ge=0, le=1)]
    v: Annotated[FiniteFloat, Field(ge=0, le=1)]
    weights: Vector


class GridRequest(Contract):
    evidence: Evidence
    variants: Annotated[list[GridVariant], Field(min_length=1, max_length=101)]


def _same(actual, expected):
    # JSON numbers may be represented as integers or floats. Booleans are
    # never accepted as numeric evidence.
    if isinstance(expected, dict):
        return isinstance(actual, dict) and actual.keys() == expected.keys() and all(
            _same(actual[key], value) for key, value in expected.items())
    if isinstance(expected, list):
        return isinstance(actual, list) and len(actual) == len(expected) and all(
            _same(a, b) for a, b in zip(actual, expected))
    if isinstance(expected, bool):
        return type(actual) is bool and actual == expected
    if isinstance(expected, (int, float)):
        return type(actual) in (int, float) and actual == expected
    return type(actual) is type(expected) and actual == expected


def _ranking_ids(result, ids):
    ranking = result["vikorRanking"]
    return {**result, "vikorRanking": {**ranking, "alternativeIds": list(ids),
            "leaderIds": [ids[i] for i in ranking["leaderIndices"]],
            "lastIds": [ids[i] for i in ranking["lastIndices"]]}}


def _validate_version(payload):
    if (not isinstance(payload, dict) or not isinstance(payload.get("evidence"), dict)
            or type(payload["evidence"].get("version")) is not int):
        raise ValueError("Invalid VIKOR evidence version")


def _verified_snapshot(evidence):
    base = evidence.base
    ids, criteria, weights = base.alternativeIds, base.criterionIds, base.weights
    n, m = len(ids), len(criteria)
    if (len(set(ids)) != n or len(set(criteria)) != m or n * m > 16384
            or len(weights) != m or len(base.directions) != m
            or len(base.matrix) != n or any(len(row) != m for row in base.matrix)
            or any(w < 0 or w > 1 for w in weights) or not any(weights)):
        raise ValueError("Invalid VIKOR snapshot dimensions or weights")
    # Reconstruct the collective matrix from the exact persisted execution input.
    # This uses the same extraction and arithmetic mean as the official adapter.
    import numpy as np
    from schemas.model_requests import GenericModelExecutionRequest
    from .executor import _input
    source = _input(GenericModelExecutionRequest.model_validate(evidence.source))
    matrix = np.mean([np.array(row, dtype=float) for row in source["matrices"].values()], axis=0).tolist()
    if (source["alternative_ids"] != ids or source["criterion_ids"] != criteria
            or source["criterion_directions"] != base.directions or source["weights"] != weights
            or source["v"] != evidence.official.get("v") or not _same(matrix, base.matrix)):
        raise ValueError("VIKOR source execution conflicts with the official snapshot")
    original = _ranking_ids(numeric_vikor(base.matrix, weights, base.directions,
                                          evidence.official.get("v")), ids)
    if not _same(evidence.official, original):
        raise ValueError("Official VIKOR evidence conflicts with the native calculation")
    return base


def run_strategy(payload):
    _validate_version(payload)
    request = Request.model_validate(payload)
    base = _verified_snapshot(request.evidence)
    ids, weights = base.alternativeIds, base.weights
    result = _ranking_ids(numeric_vikor(base.matrix, weights, base.directions, request.v), ids)
    return {"version": 1, "hash": request.hash, "rawOutput": {
        "collective_matrix": base.matrix, "matrix_used": base.matrix, **result}}


def _validate_weights(base, weights):
    if (len(weights) != len(base.criterionIds) or any(w < 0 or w > 1 for w in weights)
            or abs(sum(Fraction(str(w)) for w in weights) - 1) > Fraction(1, 10**12)):
        raise ValueError("A normalized VIKOR weight vector is required")


def run_weight_strategy(payload):
    _validate_version(payload)
    request = WeightStrategyRequest.model_validate(payload)
    base = _verified_snapshot(request.evidence)
    _validate_weights(base, request.weights)
    result = _ranking_ids(numeric_vikor(base.matrix, request.weights, base.directions, request.v),
                          base.alternativeIds)
    return {"version": 1, "hash": request.hash, "rawOutput": {
        "collective_matrix": base.matrix, "matrix_used": base.matrix, **result}}


def run_slider_grid(payload):
    _validate_version(payload)
    request = GridRequest.model_validate(payload)
    base = _verified_snapshot(request.evidence)
    if len(base.alternativeIds) * len(base.criterionIds) * len(request.variants) > 500_000:
        raise ValueError("VIKOR grid exceeds the work limit")
    samples, prepared = [], {}
    for variant in request.variants:
        # A strategy grid may retain an older official vector whose sum was
        # accepted by the original execution contract.
        if variant.weights != base.weights:
            _validate_weights(base, variant.weights)
        # The matrix and directions are fixed by the verified snapshot.
        # Reuse S/R only for an identical weight vector.
        key = tuple(variant.weights)
        if key not in prepared:
            prepared[key] = prepare_vikor(base.matrix, variant.weights, base.directions)
        result = evaluate_vikor(prepared[key], variant.v)
        q = dict(result["flow_q"])
        samples.append({"x": variant.x, "scores": result["collective_scores"],
                        "q": [q[i + 1] for i in range(len(base.alternativeIds))],
                        "ranks": result["vikorRanking"]["ranks"]})
    return {"version": 1, "samples": samples}


def run_weight_sensitivity(payload):
    _validate_version(payload)
    request = WeightRequest.model_validate(payload)
    base = _verified_snapshot(request.evidence)
    if request.criterionId not in base.criterionIds or len(base.criterionIds) < 2:
        raise ValueError("A redistributable criterion is required")
    index = base.criterionIds.index(request.criterionId)
    weights = [Fraction(str(w)) for w in base.weights]
    if abs(sum(weights) - 1) > Fraction(1, 10**12):
        raise ValueError("The official weights cannot be proportionally redistributed")
    remaining = sum(w for i, w in enumerate(weights) if i != index)
    if not remaining:
        raise ValueError("The remaining criteria have no weight to redistribute")
    v = request.evidence.official["v"]
    values = sorted(set([i / 10 for i in range(11)] + [base.weights[index]]))
    samples = []
    for value in values:
        # Preserve the exact recorded vector at the official point.
        vector = weights if value == base.weights[index] else [
            Fraction(str(value)) if i == index else w * (1 - Fraction(str(value))) / remaining
            for i, w in enumerate(weights)]
        result = numeric_vikor(base.matrix, vector, base.directions, v)
        q = dict(result["flow_q"])
        samples.append({"weight": value, "scores": [q[i + 1] for i in range(len(base.alternativeIds))],
                        "ranks": result["vikorRanking"]["ranks"]})
    return {"version": 1, "criterionId": request.criterionId, "v": v, "samples": samples}
