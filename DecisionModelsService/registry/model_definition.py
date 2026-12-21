from dataclasses import dataclass, field
from typing import Any, Callable

from pydantic import BaseModel
from registry.objective_value_capabilities import validate_objective_value_capabilities
from registry.experimental_lab import validate_experimental_lab_capability

MODEL_KINDS = {"issue", "criteriaWeighting"}


@dataclass(frozen=True)
class ModelDefinition:
    """Ficha única de un modelo ejecutable y documentable por DecisionModelsService."""

    api_model_key: str
    api_endpoint_path: str
    request_model: type[BaseModel]
    handler: Callable[[Any], Any]
    display_name: str
    small_description: str
    extended_description: str
    model_section: dict[str, Any] = field(default_factory=dict)
    request_examples: dict[str, dict[str, Any]] = field(default_factory=dict)
    response_examples: dict[str, dict[str, Any]] = field(default_factory=dict)
    implementation_status: str = "ready"

    more_info_url: str | None = None
    model_kind: str = "issue"
    requires_homogeneous_expression_domains: bool = False
    supports_creator_criteria_weighting: bool = False
    supports_expert_criteria_weighting: bool = False

    evaluation_structure_key: str = ""
    supports_consensus: bool = False
    supports_consensus_simulation: bool = False
    is_multi_criteria: bool | None = None
    uses_criteria_weights: bool = False
    uses_expert_weights: bool = False
    uses_fuzzy_criteria_weights: bool = False
    uses_criterion_types: bool = False

    supported_expression_domains: list[dict[str, Any]] = field(default_factory=list)
    objective_value_capabilities: dict[str, Any] | None = None
    experimental_lab_capability: dict[str, Any] | None = None
    parameters: list[dict[str, Any]] = field(default_factory=list)

    def __post_init__(self) -> None:
        """Valida el contrato interno mínimo de metadata."""
        validate_objective_value_capabilities(
            self.objective_value_capabilities,
            model_kind=self.model_kind,
            structure_key=self.evaluation_structure_key,
        )
        validate_experimental_lab_capability(
            self.experimental_lab_capability, model_kind=self.model_kind,
            structure_key=self.evaluation_structure_key, uses_weights=self.uses_criteria_weights,
            model_key=self.api_model_key,
        )

        if self.implementation_status not in {"ready", "scaffold"}:
            raise ValueError(
                f"ModelDefinition '{self.api_model_key}' has invalid "
                f"implementation_status '{self.implementation_status}'."
            )

        if not isinstance(self.model_section, dict):
            raise ValueError(
                f"ModelDefinition '{self.api_model_key}' requires model_section to be a dict."
            )

        if self.model_section:
            for key in ("whatItDoes", "whenToUse"):
                value = self.model_section.get(key)
                if not isinstance(value, str) or not value.strip():
                    raise ValueError(
                        f"ModelDefinition '{self.api_model_key}' requires model_section.{key} "
                        "to be a non-empty string."
                    )

            for key in ("advantages", "limitations"):
                values = self.model_section.get(key)
                if not isinstance(values, list):
                    raise ValueError(
                        f"ModelDefinition '{self.api_model_key}' requires model_section.{key} "
                        "to be a list."
                    )

                if any(not isinstance(value, str) or not value.strip() for value in values):
                    raise ValueError(
                        f"ModelDefinition '{self.api_model_key}' requires every model_section.{key} "
                        "entry to be a non-empty string."
                    )

        if self.model_kind not in MODEL_KINDS:
            raise ValueError(
                f"ModelDefinition '{self.api_model_key}' requires "
                f"model_kind in {sorted(MODEL_KINDS)}."
            )

        if not isinstance(self.requires_homogeneous_expression_domains, bool):
            raise ValueError(
                f"ModelDefinition '{self.api_model_key}' requires "
                "requires_homogeneous_expression_domains to be boolean."
            )

        if not isinstance(self.evaluation_structure_key, str) or (
            not self.evaluation_structure_key.strip()
        ):
            raise ValueError(
                f"ModelDefinition '{self.api_model_key}' requires "
                "a non-empty evaluation_structure_key."
            )

        if self.model_kind == "criteriaWeighting" and not (
            isinstance(self.supports_creator_criteria_weighting, bool)
            and isinstance(self.supports_expert_criteria_weighting, bool)
        ):
            raise ValueError(
                f"ModelDefinition '{self.api_model_key}' requires boolean "
                "criteria-weighting capability flags."
            )

        if self.model_kind == "criteriaWeighting" and not (
            self.supports_creator_criteria_weighting
            or self.supports_expert_criteria_weighting
        ):
            raise ValueError(
                f"ModelDefinition '{self.api_model_key}' must support creator-side "
                "or expert-side criteria weighting."
            )

        if not isinstance(self.supported_expression_domains, list):
            raise ValueError(
                f"ModelDefinition '{self.api_model_key}' requires "
                "supported_expression_domains to be a list."
            )

        for index, entry in enumerate(self.supported_expression_domains):
            if not isinstance(entry, dict):
                raise ValueError(
                    f"ModelDefinition '{self.api_model_key}' has invalid "
                    f"supported_expression_domains[{index}]: expected dict."
                )

            type_key = str(entry.get("typeKey") or "").strip()
            if not type_key:
                raise ValueError(
                    f"ModelDefinition '{self.api_model_key}' requires "
                    f"supported_expression_domains[{index}].typeKey."
                )

            constraints = entry.get("constraints", {})
            if constraints is not None and not isinstance(constraints, dict):
                raise ValueError(
                    f"ModelDefinition '{self.api_model_key}' requires "
                    f"supported_expression_domains[{index}].constraints to be a dict."
                )
