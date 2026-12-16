import pytest

from models.topsis.definition import MODEL_DEFINITION as TOPSIS
from registry.objective_value_capabilities import validate_objective_value_capabilities
from services.model_manifest_service import _build_manifest_entry


def capability():
    return {
        "version": 1, "inputContractVersions": [2], "representations": ["physicalNumeric"],
        "evaluationStructureKeys": ["alternativeCriteriaMatrix"], "supportsMixed": True,
        "numericConstraints": {"finite": True, "sign": "modelValidation"},
        "missingDataPolicy": "reject", "constantPolicy": "modelValidation",
        "tiePolicy": "modelValidation", "executionEnabled": False,
    }


def test_topsis_candidate_is_not_enabled():
    assert TOPSIS.objective_value_capabilities == capability()
    assert _build_manifest_entry(TOPSIS)["objectiveValueCapabilities"] == capability()
    assert TOPSIS.objective_value_capabilities["executionEnabled"] is False


@pytest.mark.parametrize("changes", [
    {"version": True}, {"version": 3}, {"inputContractVersions": [True]},
    {"representations": ["numericContinuous"]}, {"evaluationStructureKeys": ["other"]},
    {"supportsMixed": "true"}, {"numericConstraints": {"finite": False, "sign": "any"}},
    {"numericConstraints": {"finite": True, "sign": []}}, {"missingDataPolicy": "zero"},
    {"constantPolicy": "drop"}, {"executionEnabled": 1}, {"unknown": True},
])
def test_invalid_capability_is_rejected(changes):
    with pytest.raises(ValueError):
        validate_objective_value_capabilities(
            {**capability(), **changes}, model_kind="issue", structure_key="alternativeCriteriaMatrix"
        )


def test_legacy_and_weighting_models_do_not_gain_capabilities():
    from models.ahp_criteria_weights.definition import MODEL_DEFINITION as AHP
    assert AHP.objective_value_capabilities is None
    assert _build_manifest_entry(AHP)["objectiveValueCapabilities"] is None
    with pytest.raises(ValueError):
        validate_objective_value_capabilities(
            capability(), model_kind="criteriaWeighting", structure_key="alternativeCriteriaMatrix"
        )
