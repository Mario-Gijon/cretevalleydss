import json
from threading import BoundedSemaphore
from typing import Annotated, Literal

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, FiniteFloat, ValidationError
from starlette.concurrency import run_in_threadpool

from models.topsis.experimental_lab import run_weight_lab
from schemas.common import ModelExecutionResponse

router = APIRouter(tags=["Experimental Lab"])
MAX_REQUEST_BYTES = 4 * 1024 * 1024
VIKOR_WEIGHT_SLOTS = BoundedSemaphore(2)


class LabContract(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


Identifier = Annotated[str, Field(min_length=1, max_length=128)]
Hash = Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]
Vector = Annotated[list[FiniteFloat], Field(min_length=1, max_length=64)]
Matrix = Annotated[list[Vector], Field(min_length=2, max_length=256)]


class NumericBase(LabContract):
    alternativeIds: Annotated[list[Identifier], Field(min_length=2, max_length=256)]
    criterionIds: Annotated[list[Identifier], Field(min_length=1, max_length=64)]
    directions: Annotated[list[Literal["min", "max"]], Field(min_length=1, max_length=64)]
    weights: Vector
    matrix: Matrix


class NumericEvidence(LabContract):
    version: Literal[1]
    base: NumericBase
    weightedMatrix: Matrix
    positiveIdeal: Vector
    negativeIdeal: Vector
    positiveDistances: Annotated[list[FiniteFloat], Field(min_length=2, max_length=256)]
    negativeDistances: Annotated[list[FiniteFloat], Field(min_length=2, max_length=256)]
    scores: Annotated[list[FiniteFloat], Field(min_length=2, max_length=256)]
    ranking: Annotated[list[int], Field(min_length=2, max_length=256)]
    ranks: Annotated[list[int], Field(min_length=2, max_length=256)]
    discriminates: bool


class ScenarioVariant(LabContract):
    hash: Hash
    weights: Vector


class ScenarioLabRequest(LabContract):
    evidence: NumericEvidence
    rankingMode: Literal["competition", "ordinal"]
    variants: Annotated[list[ScenarioVariant], Field(min_length=1, max_length=1)]


def scenario_schema():
    schema = ScenarioLabRequest.model_json_schema()
    definitions = schema.pop("$defs", {})

    def expand(value):
        if isinstance(value, dict):
            if "$ref" in value:
                return expand(definitions[value["$ref"].rsplit("/", 1)[-1]])
            return {key: expand(item) for key, item in value.items()}
        if isinstance(value, list):
            return [expand(item) for item in value]
        return value

    return expand(schema)


def failure(message, code="LAB_INPUT_INVALID", status=422):
    return JSONResponse(status_code=status, content={
        "success": False, "message": message, "data": None,
        "error": {"code": code, "field": None, "details": None},
    })


@router.post("/experimental-lab/topsis", response_model=ModelExecutionResponse,
             openapi_extra={"requestBody": {"required": True, "content": {
                 "application/json": {"schema": {"type": "object",
                     "required": ["evidence", "rankingMode", "variants"]}}
             }}})
async def experimental_topsis(request: Request):
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_REQUEST_BYTES:
            return failure("Lab request exceeds the size limit", "LAB_REQUEST_TOO_LARGE", 413)
        body.extend(chunk)
    try:
        data = run_weight_lab(json.loads(body))
    except (ValueError, TypeError, KeyError, OverflowError) as error:
        return failure(str(error))
    return {"success": True, "message": "Weight experiments completed", "data": data, "error": None}


@router.post("/experimental-lab/topsis/scenario", response_model=ModelExecutionResponse,
             openapi_extra={"requestBody": {"required": True, "content": {
                 "application/json": {"schema": scenario_schema()}}}})
async def materialize_topsis_scenario(request: Request):
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_REQUEST_BYTES:
            return failure("Lab request exceeds the size limit", "LAB_REQUEST_TOO_LARGE", 413)
        body.extend(chunk)
    try:
        payload = ScenarioLabRequest.model_validate_json(body)
        data = run_weight_lab(payload.model_dump(), materialize=True)
    except ValidationError:
        return failure("Invalid TOPSIS scenario request")
    except (ValueError, TypeError, KeyError, OverflowError) as error:
        return failure(str(error))
    return {"success": True, "message": "Scenario evidence calculated", "data": data, "error": None}


@router.post("/experimental-lab/vikor/scenario", response_model=ModelExecutionResponse)
async def materialize_vikor_scenario(request: Request):
    from models.vikor.experimental_lab import run_strategy
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_REQUEST_BYTES:
            return failure("Lab request exceeds the size limit", "LAB_REQUEST_TOO_LARGE", 413)
        body.extend(chunk)
    try:
        data = run_strategy(json.loads(body))
    except (ValueError, TypeError, KeyError, OverflowError):
        return failure("Invalid or inconsistent VIKOR strategy evidence")
    return {"success": True, "message": "VIKOR strategy evidence calculated", "data": data, "error": None}


@router.post("/experimental-lab/vikor/weight-sensitivity", response_model=ModelExecutionResponse)
async def vikor_weight_sensitivity(request: Request):
    from models.vikor.experimental_lab import run_weight_sensitivity
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_REQUEST_BYTES:
            return failure("Lab request exceeds the size limit", "LAB_REQUEST_TOO_LARGE", 413)
        body.extend(chunk)
    if not VIKOR_WEIGHT_SLOTS.acquire(blocking=False):
        return failure("VIKOR weight sensitivity is busy", "LAB_BUSY", 429)
    try:
        try:
            data = await run_in_threadpool(run_weight_sensitivity, json.loads(body))
        except (ValueError, TypeError, KeyError, OverflowError):
            return failure("Invalid or inconsistent VIKOR weight sensitivity evidence")
    finally:
        VIKOR_WEIGHT_SLOTS.release()
    return {"success": True, "message": "VIKOR weight samples calculated", "data": data, "error": None}


@router.post("/experimental-lab/vikor/weights-scenario", response_model=ModelExecutionResponse)
@router.post("/experimental-lab/vikor/slider-grid", response_model=ModelExecutionResponse)
async def vikor_weight_experiment(request: Request):
    from models.vikor.experimental_lab import run_slider_grid, run_weight_strategy
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_REQUEST_BYTES:
            return failure("Lab request exceeds the size limit", "LAB_REQUEST_TOO_LARGE", 413)
        body.extend(chunk)
    if not VIKOR_WEIGHT_SLOTS.acquire(blocking=False):
        return failure("VIKOR experiment is busy", "LAB_BUSY", 429)
    try:
        try:
            run = run_slider_grid if request.url.path.endswith("/slider-grid") else run_weight_strategy
            data = await run_in_threadpool(run, json.loads(body))
        except (ValueError, TypeError, KeyError, OverflowError):
            return failure("Invalid or inconsistent VIKOR weight experiment")
    finally:
        VIKOR_WEIGHT_SLOTS.release()
    return {"success": True, "message": "VIKOR experiment calculated", "data": data, "error": None}
