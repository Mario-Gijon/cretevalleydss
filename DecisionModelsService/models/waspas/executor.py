from fastapi.responses import JSONResponse

from schemas.model_requests import GenericModelExecutionRequest
from services.model_executors.responses import error_response, success_response
from models.shared_alternative_matrix import normalize_collective_evaluations_by_ids
from .input import waspas_input
from .run import run_waspas


def execute_waspas(payload: GenericModelExecutionRequest) -> dict | JSONResponse:
    try:
        source = waspas_input(payload)
        results = run_waspas(source["matrices"], weights=source["weights"],
            criterion_type=source["criterion_directions"], lambda_value=source["lambda_value"],
            expert_weights=source["expert_weights"], alternative_ids=source["alternative_ids"],
            criterion_ids=source["criterion_ids"])
        ranking = results["waspasRanking"]["ranks"]
        return success_response("WASPAS executed successfully", {
            "rankedAlternatives": [{"alternativeId": source["alternative_ids"][i],
                "name": source["alternative_names"][i], "score": results["collective_scores"][i],
                "rank": ranking[i]} for i in results["collective_ranking"]],
            "collectiveEvaluations": normalize_collective_evaluations_by_ids(
                collective_matrix=results["collective_matrix"], alternative_ids=source["alternative_ids"],
                criterion_ids=source["criterion_ids"]),
            "plotsGraphic": results["plots_graphic"], "consensusMeasure": None, "rawOutput": results,
        })
    except Exception as error:
        return error_response(f"Error executing WASPAS: {error}", code="INTERNAL_ERROR")
