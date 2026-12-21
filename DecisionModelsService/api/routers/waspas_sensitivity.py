import json
from threading import BoundedSemaphore
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from models.waspas.sensitivity import weight_samples
from models.waspas.experiments import calculate_scenario, calculate_variants
from schemas.common import ModelExecutionResponse

router = APIRouter(tags=["WASPAS analysis"])
slots = BoundedSemaphore(2)
MAX_REQUEST_BYTES = 4 * 1024 * 1024


@router.post("/experimental-lab/waspas/scenario-v1", response_model=ModelExecutionResponse)
async def waspas_scenario(request: Request):
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_REQUEST_BYTES:
            return failure("WASPAS request exceeds the size limit", "WASPAS_REQUEST_TOO_LARGE", 413)
        body.extend(chunk)
    if not slots.acquire(blocking=False):
        return failure("WASPAS is busy", "WASPAS_BUSY", 429)
    try:
        try:
            data = await run_in_threadpool(calculate_scenario, json.loads(body))
        except (ValueError, TypeError, KeyError, ArithmeticError):
            return failure("Invalid WASPAS scenario evidence", "WASPAS_INPUT_INVALID")
        return {"success": True, "message": "WASPAS scenario calculated", "data": data, "error": None}
    finally:
        slots.release()


@router.post("/experimental-lab/waspas/variants", response_model=ModelExecutionResponse)
async def waspas_variants(request: Request):
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_REQUEST_BYTES:
            return failure("WASPAS request exceeds the size limit", "WASPAS_REQUEST_TOO_LARGE", 413)
        body.extend(chunk)
    if not slots.acquire(blocking=False):
        return failure("WASPAS is busy", "WASPAS_BUSY", 429)
    try:
        try:
            data = await run_in_threadpool(calculate_variants, json.loads(body))
        except (ValueError, TypeError, KeyError, ArithmeticError):
            return failure("Invalid WASPAS experiment", "WASPAS_INPUT_INVALID")
        return {"success": True, "message": "WASPAS variants calculated", "data": data, "error": None}
    finally:
        slots.release()


def failure(message, code, status=422):
    return JSONResponse(status_code=status, content={
        "success": False, "message": message, "data": None,
        "error": {"code": code, "field": None, "details": None},
    })


@router.post("/waspas/weight-sensitivity", response_model=ModelExecutionResponse)
async def waspas_weight_sensitivity(request: Request):
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_REQUEST_BYTES:
            return failure("WASPAS sensitivity request exceeds the size limit", "WASPAS_REQUEST_TOO_LARGE", 413)
        body.extend(chunk)
    if not slots.acquire(blocking=False):
        return failure("WASPAS sensitivity is busy", "WASPAS_BUSY", 429)
    try:
        try:
            data = await run_in_threadpool(weight_samples, json.loads(body))
        except (ValueError, TypeError, KeyError, ArithmeticError):
            return failure("Invalid or unsupported WASPAS sensitivity evidence", "WASPAS_INPUT_INVALID")
        return {"success": True, "message": "WASPAS sensitivity calculated", "data": data, "error": None}
    finally:
        slots.release()
