"""Versioned model metadata. This declaration never enables execution by itself."""

CAPABILITY_KEYS = {
    "version", "inputContractVersions", "representations", "evaluationStructureKeys",
    "supportsMixed", "numericConstraints", "missingDataPolicy", "constantPolicy",
    "tiePolicy", "executionEnabled",
}


def validate_objective_value_capabilities(value, *, model_kind, structure_key):
    if value is None:
        return
    if not isinstance(value, dict) or set(value) != CAPABILITY_KEYS:
        raise ValueError("Invalid objectiveValueCapabilities fields")
    if type(value["version"]) is not int or value["version"] != 1:
        raise ValueError("Unsupported objective capability version")
    versions = value["inputContractVersions"]
    if not isinstance(versions, list) or not versions or any(type(v) is not int or v != 2 for v in versions) or len(set(versions)) != len(versions):
        raise ValueError("Invalid objective input contract versions")
    if value["representations"] != ["physicalNumeric"]:
        raise ValueError("Unsupported objective representation")
    structures = value["evaluationStructureKeys"]
    if not isinstance(structures, list) or not structures or any(not isinstance(s, str) or not s.strip() or s != s.strip() for s in structures) or len(set(structures)) != len(structures):
        raise ValueError("Invalid objective evaluation structures")
    if model_kind != "issue" or structure_key not in structures:
        raise ValueError("Objective capability must match the issue evaluation structure")
    if type(value["supportsMixed"]) is not bool or type(value["executionEnabled"]) is not bool:
        raise ValueError("Objective capability flags must be boolean")
    constraints = value["numericConstraints"]
    if not isinstance(constraints, dict) or set(constraints) != {"finite", "sign"} or constraints["finite"] is not True or not isinstance(constraints["sign"], str) or constraints["sign"] not in {"any", "nonNegative", "positive", "modelValidation"}:
        raise ValueError("Invalid objective numeric constraints")
    if value["missingDataPolicy"] != "reject" or not isinstance(value["constantPolicy"], str) or value["constantPolicy"] not in {"modelValidation", "reject"} or not isinstance(value["tiePolicy"], str) or value["tiePolicy"] not in {"modelValidation", "reject"}:
        raise ValueError("Unsupported objective data policies")
