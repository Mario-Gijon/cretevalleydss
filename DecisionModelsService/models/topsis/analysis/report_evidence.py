"""Read optional interpretation evidence from the selected, frozen TOPSIS execution."""

import math


def _finite(value):
    return type(value) in (float, int) and math.isfinite(value)


def extract_report_evidence(context, facts):
    execution = max(context["rounds"], key=lambda row: row["phase"])["execution"]
    request = execution.get("input") or {}
    metadata = request.get("context") or {}
    stored = execution.get("interpretationEvidence") or {}
    setup = (context.get("issue") or {}).get("criteriaWeighting") or {}
    experts, cells, projection = _expert_evidence(request, execution["result"], facts)
    return {
        "issueName": (context.get("issue") or {}).get("name"),
        "executionType": stored.get("executionType"),
        "weightMode": setup.get("mode"),
        "experts": experts,
        "expertCells": cells,
        "expertProjection": projection,
        "sensitivity": stored.get("sensitivity") if stored.get("executionType") == "base" else None,
        "numericNormalization": bool((execution["result"].get("rawOutput") or {}).get("numericEvidence")),
        "consensusEnabled": ((context.get("issue") or {}).get("consensus") or {}).get("enabled"),
        "criterionModes": {c["id"]: c.get("evaluationMode") for c in metadata.get("criteria", [])},
    }


def _expert_evidence(request, result, facts):
    submissions = request.get("evaluations")
    if not isinstance(submissions, list) or not submissions:
        return [], [], []
    ids = set()
    experts = []
    for index, row in enumerate(submissions, 1):
        person = row.get("expert") or {}
        identifier = person.get("id")
        if not identifier or identifier in ids or not isinstance(row.get("payload"), dict):
            return [], [], []
        ids.add(identifier)
        experts.append({"name": person.get("name") or f"Expert {index}", "payload": row["payload"]})
    criteria = {c["id"]: c for c in (request.get("context") or {}).get("criteria", [])}
    cells = []
    for criterion in facts["criteria"]["items"]:
        key = criterion["criterionId"]
        source = criteria.get(key, {})
        domain = source.get("expressionDomain") or {}
        bounds = domain.get("definition") or {}
        lower, upper = bounds.get("min"), bounds.get("max")
        if (source.get("evaluationMode") == "objective" or criterion["direction"] not in {"min", "max"}
                or domain.get("typeKey") not in {"numericContinuous", "numericDiscrete"}
                or not (_finite(lower) and _finite(upper) and _finite(upper - lower) and upper > lower)):
            continue
        for item in facts["result"]["items"]:
            alternative_id = item["alternativeId"]
            values = [(expert["payload"].get(alternative_id) or {}).get(key) for expert in experts]
            if any(not _finite(value) or not lower <= value <= upper for value in values):
                continue
            lo, hi = min(values), max(values)
            if lo != hi:
                cells.append({
                    "criterion": criterion, "alternative": item, "min": lo, "max": hi,
                    "lower": [expert for expert, value in zip(experts, values) if value == lo],
                    "higher": [expert for expert, value in zip(experts, values) if value == hi],
                    "spread": (hi - lo) / (upper - lower),
                })

    projection = []
    plots = (result.get("standardResult") or {}).get("plotsGraphic") or {}
    points = plots.get("expert_points")
    raw_projection = (result.get("rawOutput") or {}).get("plots_graphic")
    # Only the native v1 adapter's ordered, already centred MDS points are attributable.
    if (len(experts) > 1 and ((request.get("context") or {}).get("issue") or {}).get("inputContractVersion") != 2
            and raw_projection == plots and isinstance(points, list) and len(points) == len(experts)
            and all(isinstance(point, list) and len(point) == 2 and all(map(_finite, point)) for point in points)):
        projection = [{"name": expert["name"], "distance": math.hypot(*point)}
                      for expert, point in zip(experts, points)]
    return [{"name": expert["name"]} for expert in experts], cells, projection
