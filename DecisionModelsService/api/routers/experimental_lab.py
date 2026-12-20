import json

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from models.topsis.experimental_lab import run_weight_lab
from schemas.common import ModelExecutionResponse

router = APIRouter(tags=["Experimental Lab"])
MAX_REQUEST_BYTES = 4 * 1024 * 1024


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
