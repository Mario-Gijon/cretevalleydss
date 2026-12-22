from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.encoders import jsonable_encoder
from fastapi.openapi.utils import get_openapi
from fastapi.responses import JSONResponse

from api.routers.private_weight_grid import router as private_weight_grid_router
from api.routers.marcos_sensitivity import router as marcos_sensitivity_router
from api.routers.aras_sensitivity import router as aras_sensitivity_router
from api.routers.waspas_sensitivity import router as waspas_sensitivity_router
from api.routers.edas_sensitivity import router as edas_sensitivity_router
from api.routers.experimental_lab import router as experimental_lab_router
from api.routers.health import router as health_router
from api.routers.model_manifest import router as model_manifest_router
from api.routers.models import router as models_router
from api.routers.results_analysis import router as results_analysis_router
from api.routers.system import router as system_router


def _ensure_error_example_nulls(openapi_schema: dict) -> None:
    """Restaura campos null del contrato en ejemplos OpenAPI de error."""

    for path_data in openapi_schema.get("paths", {}).values():
        for operation in path_data.values():
            responses = operation.get("responses", {})

            for response in responses.values():
                media = response.get("content", {}).get("application/json", {})

                example = media.get("example")
                if isinstance(example, dict):
                    _patch_error_example(example)

                for example_data in media.get("examples", {}).values():
                    value = example_data.get("value")
                    if isinstance(value, dict):
                        _patch_error_example(value)


def _patch_error_example(example: dict) -> None:
    if example.get("success") is not False:
        return

    example.setdefault("data", None)
    error = example.setdefault("error", {})
    if isinstance(error, dict):
        error.setdefault("field", None)
        error.setdefault("details", None)


def create_application() -> FastAPI:
    """Crea la aplicación FastAPI con rutas y configuración comunes."""

    app = FastAPI(
        title="CreteValley Decision Models Service",
        description=(
            "Internal FastAPI microservice for executing CreteValley decision models "
            "and exposing the published model manifest. Uses the standard "
            "`success`, `message`, `data` and `error` response contract."
        ),
        version="1.0.0",
    )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(_, exc: RequestValidationError):
        return JSONResponse(
            status_code=422,
            content={
                "success": False,
                "message": "Validation error",
                "data": None,
                "error": {
                    "code": "VALIDATION_ERROR",
                    "field": None,
                    "details": jsonable_encoder(exc.errors()),
                },
            },
        )

    app.include_router(health_router)
    app.include_router(model_manifest_router)
    app.include_router(system_router)
    app.include_router(results_analysis_router)
    app.include_router(experimental_lab_router)
    app.include_router(private_weight_grid_router)
    app.include_router(edas_sensitivity_router)
    app.include_router(marcos_sensitivity_router)
    app.include_router(aras_sensitivity_router)
    app.include_router(waspas_sensitivity_router)
    app.include_router(models_router)

    def custom_openapi():
        if app.openapi_schema:
            return app.openapi_schema

        openapi_schema = get_openapi(
            title=app.title,
            version=app.version,
            description=app.description,
            routes=app.routes,
        )
        _ensure_error_example_nulls(openapi_schema)
        app.openapi_schema = openapi_schema
        return app.openapi_schema

    app.openapi = custom_openapi

    return app
