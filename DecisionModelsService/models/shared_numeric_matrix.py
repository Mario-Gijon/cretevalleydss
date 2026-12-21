"""Validate numeric ranking inputs and retain exact decimal values."""
from fractions import Fraction
from models.shared_alternative_matrix import extract_id_keyed_alternative_criteria_input
from .shared_numeric_values import number


def criterion_direction(value, model="Numeric ranking"):
    direction = {"benefit": "max", "max": "max", "cost": "min", "min": "min"}.get(str(value).strip().lower())
    if not direction:
        raise ValueError(f"{model} criteria must be benefit or cost")
    return direction


def numeric_value(value, criterion, field, model="Numeric ranking"):
    domain = criterion.get("expressionDomain") or {}
    kind, definition = domain.get("typeKey"), domain.get("definition") or {}
    if kind not in ("numericContinuous", "numericDiscrete"):
        raise ValueError(f"{model} requires numeric expression domains")
    v = number(value, field)
    low, high = number(definition.get("min"), "domain minimum"), number(definition.get("max"), "domain maximum")
    if not low <= v <= high:
        raise ValueError(f"{field} is outside its numeric domain")
    if kind == "numericDiscrete":
        step = number(definition.get("step"), "domain step")
        if step <= 0:
            raise ValueError("Domain step must be positive")
        offset = (v-low)/step
        nearest = round(offset)
        if abs(offset - nearest) > Fraction(1, 10**9):
            raise ValueError(f"{field} does not match the domain step")
        v = low + nearest * step
    return v


def expert_key(expert, index):
    for key in ("id", "email", "name"):
        value = str(expert.get(key) or "").strip()
        if value:
            return value
    return f"expert_{index+1}"


def numeric_ranking_input(payload, model):
    context = payload.context or {}
    alternatives, criteria = context.get("alternatives") or [], context.get("criteria") or []
    ids, cids = [a.get("id") for a in alternatives], [c.get("id") for c in criteria]
    if (not ids or not cids or any(not isinstance(i, str) or not i.strip() for i in ids+cids)
            or len(set(ids)) != len(ids) or len(set(cids)) != len(cids)
            or any(not isinstance(x.get("name"), str) or not x["name"].strip() for x in alternatives+criteria)):
        raise ValueError(f"{model} requires unique named alternatives and criteria")
    directions = [criterion_direction(c.get("type"), model) for c in criteria]
    raw_weights = (payload.modelParameters or {}).get("weights") or {}
    if not isinstance(raw_weights, dict) or set(raw_weights) != set(cids):
        raise ValueError(f"{model} weights must match the criteria")
    weights = [number(raw_weights[c], "weight") for c in cids]
    if any(w < 0 or w > 1 for w in weights) or not any(weights):
        raise ValueError(f"{model} weights must be between zero and one with at least one positive weight")
    version = (context.get("issue") or {}).get("inputContractVersion", 1)
    if version not in (1, 2):
        raise ValueError(f"Unsupported {model} input contract version")
    evaluations = payload.evaluations or []
    expert_keys = [expert_key(e.get("expert") or {}, i) for i, e in enumerate(evaluations)]
    if len(set(expert_keys)) != len(expert_keys):
        raise ValueError(f"{model} expert identifiers must be unique")
    if version == 2:
        modes = [c.get("evaluationMode") for c in criteria]
        if any(mode not in ("objective", "expert") for mode in modes):
            raise ValueError("Every criterion requires an evaluation mode")
        expert_ids = {c["id"] for c in criteria if c["evaluationMode"] == "expert"}
        if bool(expert_ids) != bool(evaluations):
            raise ValueError("Expert evaluations must match the expert criteria")
        for c in criteria:
            if c["evaluationMode"] == "objective":
                values = c.get("objectiveValues")
                if not isinstance(values, dict) or set(values) != set(ids):
                    raise ValueError("Objective values must cover exactly the alternatives")
                for value in values.values():
                    number(value, "objective value")
        matrices = {}
        for k, evaluation in enumerate(evaluations or [{}]):
            cells = evaluation.get("payload") or {}
            if expert_ids and (not isinstance(cells, dict) or set(cells) != set(ids)
                    or any(not isinstance(row, dict) or set(row) != expert_ids for row in cells.values())):
                raise ValueError("Expert evaluations must contain exactly the expert criteria and alternatives")
            matrix = []
            for aid in ids:
                row = []
                for c in criteria:
                    if c["evaluationMode"] == "objective":
                        value = number(c["objectiveValues"][aid], "objective value")
                    else:
                        value = numeric_value(cells[aid][c["id"]], c, f"{aid}.{c['id']}", model)
                    row.append(value)
                matrix.append(row)
            matrices[str(k)] = matrix
        extracted = {"matrices": matrices, "alternative_names": [a["name"] for a in alternatives],
                     "criterion_names": [c["name"] for c in criteria]}
    else:
        extracted = extract_id_keyed_alternative_criteria_input(
            payload=payload, expert_key_fn=expert_key, evaluation_value_fn=lambda v, c, f: numeric_value(v, c, f, model))
    return {**extracted, "alternative_ids": ids, "criterion_ids": cids,
            "criterion_directions": directions, "weights": weights}
