from typing import Any
from fastapi.responses import JSONResponse
from schemas.model_requests import GenericModelExecutionRequest
from services.model_executors.responses import error_response, success_response
from models.shared_alternative_matrix import normalize_collective_evaluations_by_ids
from .input import aras_input
from .run import run_aras


def _normalize_collective_evaluations(
    *,
    collective_matrix: Any,
    alternative_ids: list[str],
    criterion_ids: list[str],
) -> dict[str, dict[str, Any]]:
    return normalize_collective_evaluations_by_ids(
        collective_matrix=collective_matrix,
        alternative_ids=alternative_ids,
        criterion_ids=criterion_ids,
    )


def _output(
    *,
    run_result: dict[str, Any],
    alternative_ids: list[str],
    alternative_names: list[str],
    criterion_ids: list[str],
    criterion_names: list[str],
) -> dict[str, Any]:
    ranking_indexes = run_result.get("collective_ranking")
    collective_scores = run_result.get("collective_scores")

    if not isinstance(ranking_indexes, list):
        raise ValueError("ARAS output is missing collective_ranking")
    if not isinstance(collective_scores, list):
        raise ValueError("ARAS output is missing collective_scores")

    if len(ranking_indexes) == 0:
        raise ValueError("ARAS output collective_ranking is empty")

    ranked_alternatives = []
    for rank_position, ranking_index in enumerate(ranking_indexes, start=1):
        alternative_index = int(ranking_index)
        if alternative_index < 0 or alternative_index >= len(alternative_names):
            raise ValueError("ARAS collective_ranking contains out-of-range index")
        alternative_name = alternative_names[alternative_index]
        score = collective_scores[alternative_index]
        ranked_alternatives.append(
            {
                "alternativeId": alternative_ids[alternative_index],
                "name": alternative_name,
                "score": float(score),
                "rank": run_result["arasRanking"]["ranks"][alternative_index],
            }
        )

    return {
        "rankedAlternatives": ranked_alternatives,
        "collectiveEvaluations": _normalize_collective_evaluations(
            collective_matrix=run_result.get("collective_matrix"),
            alternative_ids=alternative_ids,
            criterion_ids=criterion_ids,
        ),
        "plotsGraphic": {},
        "consensusMeasure": None,
        "rawOutput": run_result,
    }


def execute_aras(payload: GenericModelExecutionRequest) -> dict[str, Any] | JSONResponse:
    try:
        execution_input = aras_input(payload)

        results = run_aras(
            execution_input["matrices"],
            weights=execution_input["weights"],
            criterion_type=execution_input["criterion_directions"],
            alternative_ids=execution_input["alternative_ids"], criterion_ids=execution_input["criterion_ids"],
        )

        return success_response(
            "ARAS executed successfully",
            _output(
                run_result=results,
                alternative_ids=execution_input["alternative_ids"],
                alternative_names=execution_input["alternative_names"],
                criterion_ids=execution_input["criterion_ids"],
                criterion_names=execution_input["criterion_names"],
            ),
        )
    except Exception as error:
        return error_response(f"Error executing ARAS: {error}", code="INTERNAL_ERROR")
