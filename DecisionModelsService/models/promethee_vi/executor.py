from fastapi.responses import JSONResponse

from schemas.model_requests import GenericModelExecutionRequest
from services.model_executors.responses import error_response, success_response
from models.shared_alternative_matrix import normalize_collective_evaluations_by_ids
from .input import promethee_input
from .run import calculate_evidence


def execute_promethee_vi(payload: GenericModelExecutionRequest) -> dict | JSONResponse:
    try:
        source = promethee_input(payload)
        raw = calculate_evidence(source)
        ranking = raw["prometheeViRanking"]
        ids, names = source["alternative_ids"], source["alternative_names"]
        return success_response("PROMETHEE VI executed successfully", {
            "rankedAlternatives": [{"alternativeId": ids[i], "name": names[i], "score": ranking["scores"][i],
                                    "rank": ranking["ranks"][i]} for i in ranking["order"]],
            "collectiveEvaluations": normalize_collective_evaluations_by_ids(
                collective_matrix=raw["collective_matrix"], alternative_ids=ids, criterion_ids=source["criterion_ids"]),
            "plotsGraphic": raw["plots_graphic"], "consensusMeasure": None, "rawOutput": raw})
    except (ValueError, TypeError, ArithmeticError, KeyError) as error:
        return error_response(f"Error executing PROMETHEE VI: {error}", code="INTERNAL_ERROR")
