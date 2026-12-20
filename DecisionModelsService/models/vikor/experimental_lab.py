"""VIKOR strategy experiments on a verified official numeric snapshot."""
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, FiniteFloat

from .numeric_contract import numeric_vikor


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


def run_strategy(payload):
    if (not isinstance(payload, dict) or not isinstance(payload.get("evidence"), dict)
            or type(payload["evidence"].get("version")) is not int):
        raise ValueError("Invalid VIKOR evidence version")
    request = Request.model_validate(payload)
    base = request.evidence.base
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
    source = _input(GenericModelExecutionRequest.model_validate(request.evidence.source))
    matrix = np.mean([np.array(row, dtype=float) for row in source["matrices"].values()], axis=0).tolist()
    if (source["alternative_ids"] != ids or source["criterion_ids"] != criteria
            or source["criterion_directions"] != base.directions or source["weights"] != weights
            or source["v"] != request.evidence.official.get("v") or not _same(matrix, base.matrix)):
        raise ValueError("VIKOR source execution conflicts with the official snapshot")
    original = _ranking_ids(numeric_vikor(base.matrix, weights, base.directions,
                                          request.evidence.official.get("v")), ids)
    if not _same(request.evidence.official, original):
        raise ValueError("Official VIKOR evidence conflicts with the native calculation")
    result = _ranking_ids(numeric_vikor(base.matrix, weights, base.directions, request.v), ids)
    return {"version": 1, "hash": request.hash, "rawOutput": {
        "collective_matrix": base.matrix, "matrix_used": base.matrix, **result}}
