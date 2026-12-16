import ast

import pytest
from pydantic import ValidationError

from schemas.scaffold_model import ModelScaffoldPreviewRequest
from services.model_scaffold_preview import build_model_scaffold_preview


def request(**changes):
    return ModelScaffoldPreviewRequest(
        apiModelKey="objective_example", displayName="Objective example",
        smallDescription="Synthetic model", extendedDescription="Synthetic scaffold",
        modelKind="issue", evaluationStructureKey="alternativeCriteriaMatrix", **changes,
    )


def capability():
    return {
        "version": 1, "inputContractVersions": [2], "representations": ["physicalNumeric"],
        "evaluationStructureKeys": ["alternativeCriteriaMatrix"], "supportsMixed": True,
        "numericConstraints": {"finite": True, "sign": "modelValidation"},
        "missingDataPolicy": "reject", "constantPolicy": "modelValidation",
        "tiePolicy": "modelValidation", "executionEnabled": False,
    }


def definition(preview):
    return next(file.content for file in preview.files if file.path.endswith("/definition.py"))


def test_generated_models_do_not_infer_objective_support():
    assert "objective_value_capabilities=None" in definition(build_model_scaffold_preview(request()))


def test_explicit_capability_is_preserved_in_generated_definition():
    generated = definition(build_model_scaffold_preview(request(objectiveValueCapabilities=capability())))
    tree = ast.parse(generated)
    model = next(node for node in ast.walk(tree) if isinstance(node, ast.Call)
                 and isinstance(node.func, ast.Name) and node.func.id == "ModelDefinition")
    declaration = next(keyword.value for keyword in model.keywords if keyword.arg == "objective_value_capabilities")
    assert ast.literal_eval(declaration) == capability()


@pytest.mark.parametrize("changes", [
    {"version": 2}, {"evaluationStructureKeys": ["other"]},
    {"missingDataPolicy": "zero"}, {"supportsMixed": "yes"},
    {"version": True}, {"version": 1.0}, {"inputContractVersions": [2.0]},
    {"numericConstraints": {"finite": 1, "sign": "any"}},
])
def test_invalid_capabilities_are_rejected(changes):
    with pytest.raises(ValidationError):
        request(objectiveValueCapabilities={**capability(), **changes})
