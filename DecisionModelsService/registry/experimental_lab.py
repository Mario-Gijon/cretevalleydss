"""Supported experimental lab input contracts."""

NUMERIC_TOPSIS_WEIGHTS = {"version": 1, "contract": "topsisNumericWeightsV1"}
NUMERIC_VIKOR_WEIGHTS = {"version": 1, "contract": "vikorNumericWeightsV1"}
WASPAS_EXPERIMENTS = {"version": 1, "contract": "waspasNumericExperimentsV1"}
NUMERIC_EDAS_WEIGHTS = {"version": 1, "contract": "edasNumericWeightsV1"}
NUMERIC_ARAS_WEIGHTS = {"version": 1, "contract": "arasNumericWeightsV1"}
NUMERIC_MARCOS_WEIGHTS = {"version": 1, "contract": "marcosNumericWeightsV1"}

NUMERIC_WEIGHT_CAPABILITIES = {
    "edas": NUMERIC_EDAS_WEIGHTS, "aras": NUMERIC_ARAS_WEIGHTS, "marcos": NUMERIC_MARCOS_WEIGHTS,
}


def validate_experimental_lab_capability(value, *, model_kind, structure_key, uses_weights, model_key):
    if value is None:
        return
    if (not isinstance(value, dict) or type(value.get("version")) is not int
            or not (value == NUMERIC_TOPSIS_WEIGHTS or
                    (model_key == "vikor" and value == NUMERIC_VIKOR_WEIGHTS) or
                    (model_key == "waspas" and value == WASPAS_EXPERIMENTS) or
                    (model_key in NUMERIC_WEIGHT_CAPABILITIES
                     and value == NUMERIC_WEIGHT_CAPABILITIES[model_key])) or model_kind != "issue"
            or structure_key != "alternativeCriteriaMatrix" or uses_weights is not True):
        raise ValueError("Invalid experimental_lab_capability declaration")
