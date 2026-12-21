import json
from threading import BoundedSemaphore
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from models.aras.sensitivity import weight_samples
from schemas.common import ModelExecutionResponse

router = APIRouter(tags=["ARAS analysis"])
slots = BoundedSemaphore(2)
MAX_REQUEST_BYTES = 4 * 1024 * 1024


def failure(message, code, status=422):
    return JSONResponse(status_code=status, content={
        "success": False, "message": message, "data": None,
        "error": {"code": code, "field": None, "details": None},
    })


@router.post("/aras/weight-sensitivity", response_model=ModelExecutionResponse)
async def aras_weight_sensitivity(request: Request):
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_REQUEST_BYTES:
            return failure("ARAS sensitivity request exceeds the size limit", "ARAS_REQUEST_TOO_LARGE", 413)
        body.extend(chunk)
    if not slots.acquire(blocking=False):
        return failure("ARAS sensitivity is busy", "ARAS_BUSY", 429)
    try:
        try:
            data = await run_in_threadpool(weight_samples, json.loads(body))
        except (ValueError, TypeError, KeyError, ArithmeticError):
            return failure("Invalid or unsupported ARAS sensitivity evidence", "ARAS_INPUT_INVALID")
        return {"success": True, "message": "ARAS sensitivity calculated", "data": data, "error": None}
    finally:
        slots.release()
