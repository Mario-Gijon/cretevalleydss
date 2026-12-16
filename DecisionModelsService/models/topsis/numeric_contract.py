"""Version 2 numeric TOPSIS input and vector-normalized distances."""

import math
from typing import Any


def finite_number(value: Any, field: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{field} must be a finite number")
    try:
        number = float(value)
    except OverflowError as error:
        raise ValueError(f"{field} must be a finite number") from error
    if not math.isfinite(number):
        raise ValueError(f"{field} must be a finite number")
    return number


def preference_number(value: Any, criterion: dict) -> float:
    domain = criterion.get("expressionDomain") or {}
    if domain.get("typeKey") not in ("numericContinuous", "numericDiscrete"):
        raise ValueError("Expert criteria require a numeric expression domain")
    definition = domain.get("definition") or {}
    number = finite_number(value, criterion["id"])
    minimum = finite_number(definition.get("min"), "domain minimum")
    maximum = finite_number(definition.get("max"), "domain maximum")
    if not minimum <= number <= maximum:
        raise ValueError("Expert preference is outside its expression domain")
    if domain["typeKey"] == "numericDiscrete":
        step = finite_number(definition.get("step"), "domain step")
        if step <= 0 or not math.isclose((number - minimum) / step,
                                         round((number - minimum) / step), abs_tol=1e-8):
            raise ValueError("Expert preference does not match the domain step")
    return number


def numeric_input(context: dict, evaluations: list) -> dict:
    alternatives = context.get("alternatives") or []
    criteria = context.get("criteria") or []
    if len(alternatives) < 2 or not criteria:
        raise ValueError("At least two alternatives and one criterion are required")
    alternative_ids = [item["id"] for item in alternatives]
    criterion_ids = [item["id"] for item in criteria]
    if (any(not isinstance(i, str) or not i for i in alternative_ids + criterion_ids)
            or len(set(alternative_ids)) != len(alternative_ids)
            or len(set(criterion_ids)) != len(criterion_ids)):
        raise ValueError("Alternative and criterion identifiers must be unique")
    modes = [item.get("evaluationMode") for item in criteria]
    if any(mode not in ("objective", "expert") for mode in modes):
        raise ValueError("Every criterion requires an evaluationMode")
    expert_ids = {c for c, mode in zip(criterion_ids, modes) if mode == "expert"}
    criteria_by_id = {item["id"]: item for item in criteria}
    objective_ids = set(criterion_ids) - expert_ids
    if expert_ids and not evaluations:
        raise ValueError("Expert evaluations are required")
    if not expert_ids and evaluations:
        raise ValueError("Objective-only decisions do not accept expert evaluations")
    matrices = []
    seen_experts = set()
    for evaluation in evaluations:
        expert_id = (evaluation.get("expert") or {}).get("id")
        if not expert_id or expert_id in seen_experts:
            raise ValueError("Expert identifiers must be unique")
        seen_experts.add(expert_id)
        payload = evaluation.get("payload")
        if not isinstance(payload, dict) or set(payload) != set(alternative_ids):
            raise ValueError("Expert evaluation alternatives do not match")
        matrix = []
        for alternative_id in alternative_ids:
            row = payload[alternative_id]
            if not isinstance(row, dict) or set(row) != expert_ids:
                raise ValueError("Expert evaluation must contain only expert criteria")
            matrix.append({key: preference_number(row[key], criteria_by_id[key]) for key in expert_ids})
        matrices.append(matrix)
    collective = []
    for row_index, alternative_id in enumerate(alternative_ids):
        row = []
        for criterion, mode in zip(criteria, modes):
            key = criterion["id"]
            if mode == "objective":
                values = criterion.get("objectiveValues")
                if not isinstance(values, dict) or set(values) != set(alternative_ids):
                    raise ValueError(f"Objective values for {key} must cover all alternatives")
                value = finite_number(values[alternative_id], key)
            else:
                value = math.fsum(matrix[row_index][key] / len(matrices) for matrix in matrices)
            row.append(value)
        collective.append(row)
    return {"collective_matrix": collective, "alternative_ids": alternative_ids,
            "criterion_ids": criterion_ids}


def numeric_topsis(matrix: list[list[float]], weights: list[float], directions: list[str]) -> dict:
    if len(matrix) < 2 or not weights or len(weights) != len(directions):
        raise ValueError("Invalid TOPSIS dimensions")
    if any(len(row) != len(weights) for row in matrix):
        raise ValueError("Invalid TOPSIS matrix shape")
    weights = [finite_number(w, "weight") for w in weights]
    if any(w < 0 or w > 1 for w in weights) or not any(weights):
        raise ValueError("Weights must be between zero and one with at least one positive weight")
    if any(direction not in ("max", "min") for direction in directions):
        raise ValueError("Invalid criterion direction")
    matrix = [[finite_number(v, "matrix value") for v in row] for row in matrix]
    columns = list(zip(*matrix))
    normalized = []
    for column in columns:
        scale = max(abs(value) for value in column)
        if scale == 0:
            normalized.append([0.0] * len(column))
        else:
            scaled = [value / scale for value in column]
            norm = math.hypot(*scaled)
            normalized.append([value / norm for value in scaled])
    weighted = [[normalized[j][i] * weights[j] for j in range(len(weights))]
                for i in range(len(matrix))]
    best = [max(col) if direction == "max" else min(col)
            for col, direction in zip(zip(*weighted), directions)]
    worst = [min(col) if direction == "max" else max(col)
             for col, direction in zip(zip(*weighted), directions)]
    scores = []
    for row in weighted:
        d_best = math.dist(row, best)
        d_worst = math.dist(row, worst)
        scores.append(0.5 if d_best + d_worst == 0 else d_worst / (d_best + d_worst))
    # Equal scores receive the same competition rank. Original order breaks display ties only.
    order = sorted(range(len(scores)), key=lambda index: -scores[index])
    ranks = [0] * len(scores)
    last_score = None
    rank = 0
    for position, index in enumerate(order, 1):
        if last_score is None or not math.isclose(scores[index], last_score, rel_tol=1e-12, abs_tol=1e-15):
            rank = position
            last_score = scores[index]
        ranks[index] = rank
    return {"collective_matrix": matrix, "matrix_used": weighted,
            "collective_scores": scores, "collective_ranking": order,
            "ranks": ranks, "discriminates": any(a != b for a, b in zip(best, worst))}
