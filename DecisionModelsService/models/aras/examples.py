from typing import Any


NUMERIC_MATRIX_DOMAIN: dict[str, Any] = {
    "name": "Numeric 0-10",
    "typeKey": "numericContinuous",
    "definition": {
        "min": 0.0,
        "max": 10.0,
    },
}

ARAS_REQUEST_EXAMPLES: dict[str, dict[str, Any]] = {
    "basic_numeric_matrix": {
        "summary": "Basic numeric matrix request",
        "description": (
            "Executes ARAS with three alternatives, three criteria, two experts, "
            "numeric ratings, criterion weights, and benefit/cost criterion types."
        ),
        "value": {
            "context": {
                "issue": {
                    "id": "issue-aras-001",
                    "name": "Supplier selection with ARAS",
                    "consensusThreshold": None,
                    "consensusMaxPhases": None,
                },
                "alternatives": [
                    {"id": "alt-supplier-a", "name": "Supplier A"},
                    {"id": "alt-supplier-b", "name": "Supplier B"},
                    {"id": "alt-supplier-c", "name": "Supplier C"},
                ],
                "criteria": [
                    {
                        "id": "crit-quality",
                        "name": "Quality",
                        "type": "benefit",
                        "expressionDomain": NUMERIC_MATRIX_DOMAIN,
                    },
                    {
                        "id": "crit-cost",
                        "name": "Cost",
                        "type": "cost",
                        "expressionDomain": NUMERIC_MATRIX_DOMAIN,
                    },
                    {
                        "id": "crit-delivery",
                        "name": "Delivery reliability",
                        "type": "benefit",
                        "expressionDomain": NUMERIC_MATRIX_DOMAIN,
                    },
                ],
                "consensusPhase": 0,
                "previousStageResult": None,
                "structure": {
                    "key": "alternativeCriteriaMatrix",
                    "stage": "alternativeEvaluation",
                },
            },
            "modelParameters": {
                "weights": {
                    "crit-quality": 0.45,
                    "crit-cost": 0.35,
                    "crit-delivery": 0.20,
                }
            },
            "evaluations": [
                {
                    "expert": {
                        "id": "expert-ana",
                        "name": "Ana Torres",
                        "email": "ana.torres@example.com",
                    },
                    "payload": {
                        "alt-supplier-a": {
                            "crit-quality": 8.0,
                            "crit-cost": 6.0,
                            "crit-delivery": 7.0,
                        },
                        "alt-supplier-b": {
                            "crit-quality": 7.0,
                            "crit-cost": 5.0,
                            "crit-delivery": 8.0,
                        },
                        "alt-supplier-c": {
                            "crit-quality": 9.0,
                            "crit-cost": 8.0,
                            "crit-delivery": 6.0,
                        },
                    },
                },
                {
                    "expert": {
                        "id": "expert-luis",
                        "name": "Luis Romero",
                        "email": "luis.romero@example.com",
                    },
                    "payload": {
                        "alt-supplier-a": {
                            "crit-quality": 7.0,
                            "crit-cost": 6.0,
                            "crit-delivery": 8.0,
                        },
                        "alt-supplier-b": {
                            "crit-quality": 8.0,
                            "crit-cost": 4.0,
                            "crit-delivery": 9.0,
                        },
                        "alt-supplier-c": {
                            "crit-quality": 9.0,
                            "crit-cost": 7.0,
                            "crit-delivery": 7.0,
                        },
                    },
                },
            ],
        },
    }
}


# The example is generated from its request using the current numeric contract.
from models.aras.executor import execute_aras
from schemas.model_requests import GenericModelExecutionRequest

_example = execute_aras(GenericModelExecutionRequest.model_validate(
    ARAS_REQUEST_EXAMPLES["basic_numeric_matrix"]["value"]))
ARAS_RESPONSE_EXAMPLES = {
    "success": {"summary": "Successful execution", "description": "Numeric ARAS execution.", "value": _example},
    "error": {"summary": "Execution error", "value": {
        "success": False, "message": "Error executing ARAS: <reason>", "data": None,
        "error": {"code": "INTERNAL_ERROR", "field": None, "details": None}}},
}
__all__ = ["ARAS_REQUEST_EXAMPLES", "ARAS_RESPONSE_EXAMPLES"]
