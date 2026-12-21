from fastapi.responses import JSONResponse

from schemas.model_requests import GenericModelExecutionRequest
from services.model_executors.responses import error_response, success_response
from models.shared_alternative_matrix import normalize_collective_evaluations_by_ids
from .input import marcos_input
from .run import run_marcos


def execute_marcos(payload: GenericModelExecutionRequest) -> dict | JSONResponse:
    try:
        source = marcos_input(payload)
        result = run_marcos(source["matrices"], source["weights"], source["criterion_directions"],
                            source["alternative_ids"], source["criterion_ids"])
        return success_response("MARCOS executed successfully", {
            "rankedAlternatives": [{"alternativeId": source["alternative_ids"][i],
                "name": source["alternative_names"][i], "score": result["collective_scores"][i],
                "rank": result["marcosRanking"]["ranks"][i]} for i in result["collective_ranking"]],
            "collectiveEvaluations": normalize_collective_evaluations_by_ids(
                collective_matrix=result["collective_matrix"], alternative_ids=source["alternative_ids"],
                criterion_ids=source["criterion_ids"]),
            "plotsGraphic": result["plots_graphic"], "consensusMeasure": None, "rawOutput": result})
    except Exception as error:
        return error_response(f"Error executing MARCOS: {error}", code="INTERNAL_ERROR")
