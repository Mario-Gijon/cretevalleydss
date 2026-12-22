import json
from threading import BoundedSemaphore

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from models.private_weight_grid import ADAPTERS, calculate_batch
from schemas.common import ModelExecutionResponse

router = APIRouter(tags=["Experimental Lab"])
slots = BoundedSemaphore(2)
MAX_REQUEST_BYTES = 4 * 1024 * 1024


def failure(message, code, status):
    return JSONResponse(status_code=status, content={
        "success": False, "message": message, "data": None,
        "error": {"code": code, "field": None, "details": None},
    })


@router.post("/experimental-lab/numeric-weights/grid-batch/{model}", response_model=ModelExecutionResponse)
async def private_weight_grid(model: str, request: Request):
    if model not in ADAPTERS:
        return failure("Unsupported weight model", "LAB_GRID_INVALID", 422)
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_REQUEST_BYTES:
            return failure("Grid request exceeds the size limit", "LAB_GRID_TOO_LARGE", 413)
        body.extend(chunk)
    if not slots.acquire(blocking=False):
        return failure("Weight grid is busy", "LAB_GRID_BUSY", 429)
    try:
        try:
            data = await run_in_threadpool(calculate_batch, model, json.loads(body))
        except TimeoutError:
            return failure("Weight grid exceeded its time limit", "LAB_GRID_TIMEOUT", 503)
        except (ValueError, TypeError, KeyError, ArithmeticError):
            return failure("Invalid weight grid evidence", "LAB_GRID_INVALID", 422)
        return {"success": True, "message": "Weight grid calculated", "data": data, "error": None}
    finally:
        slots.release()
