"""Read the existing numeric matrix contract without criterion directions."""
from models.shared_alternative_matrix import extract_id_keyed_alternative_criteria_input
from models.shared_numeric_matrix import expert_key, numeric_value
from models.shared_numeric_values import number


def promethee_input(payload):
    context = payload.context or {}
    alternatives, criteria = context.get("alternatives") or [], context.get("criteria") or []
    ids = [a.get("id") for a in alternatives]
    cids = [c.get("id") for c in criteria]
    if (not ids or not cids or any(not isinstance(i, str) or not i.strip() for i in ids+cids)
            or len(set(ids)) != len(ids) or len(set(cids)) != len(cids)):
        raise ValueError("Unique alternative and criterion IDs are required")
    if (context.get("structure") or {}).get("key", "alternativeCriteriaMatrix") != "alternativeCriteriaMatrix":
        raise ValueError("PROMETHEE VI requires an alternative criteria matrix")
    extracted = extract_id_keyed_alternative_criteria_input(
        payload=payload, expert_key_fn=expert_key,
        evaluation_value_fn=lambda v, c, f: numeric_value(v, c, f, "PROMETHEE VI"))
    params = payload.modelParameters or {}

    def values(key):
        raw = params.get(key)
        if not isinstance(raw, dict) or set(raw) != set(cids):
            raise ValueError(f"{key} must contain exactly the criterion IDs")
        return [number(raw[c], key) for c in cids]

    functions = params.get("f")
    if not isinstance(functions, dict) or set(functions) != set(cids):
        raise ValueError("f must contain exactly the criterion IDs")
    return {**extracted, "q": values("q"), "p": values("p"), "s": values("s"),
            "f": [functions[c] for c in cids], "lower": values("w_lower"), "upper": values("w_upper"),
            "iterations": params.get("iterations", 1000)}
