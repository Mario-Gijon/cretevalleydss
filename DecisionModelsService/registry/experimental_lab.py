"""Supported experimental lab input contracts."""

NUMERIC_TOPSIS_WEIGHTS = {"version": 1, "contract": "topsisNumericWeightsV1"}


def validate_experimental_lab_capability(value, *, model_kind, structure_key, uses_weights):
    if value is None:
        return
    if (not isinstance(value, dict) or type(value.get("version")) is not int
            or value != NUMERIC_TOPSIS_WEIGHTS or model_kind != "issue"
            or structure_key != "alternativeCriteriaMatrix" or uses_weights is not True):
        raise ValueError("Invalid experimental_lab_capability declaration")
