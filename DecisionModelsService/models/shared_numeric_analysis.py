"""Evidence-backed comparisons of recorded numeric expert evaluations."""
from models.numeric_analysis_text import named


def expert_contrast(data):
    request = data["request"]
    evaluations = request.evaluations or []
    if len(evaluations) < 2:
        return None
    try:
        experts = [e["expert"] for e in evaluations]
        if (any(not isinstance(e.get("id"), str) or not isinstance(e.get("name"), str)
                or not e["name"].strip() for e in experts)
                or len({e["id"] for e in experts}) != len(experts)):
            return None
        context = request.context
        for c in sorted(context["criteria"], key=lambda x: x["id"]):
            if c.get("evaluationMode") == "objective":
                continue
            for a in sorted(context["alternatives"], key=lambda x: x["id"]):
                values = sorted(((e["expert"], e["payload"][a["id"]][c["id"]]) for e in evaluations),
                                key=lambda x: (x[1], x[0]["id"]))
                if values[0][1] != values[-1][1]:
                    low, high = values[0], values[-1]
                    return (f"On {named(c)}, {named(low[0])} rated {named(a)} {low[1]} and "
                            f"{named(high[0])} rated it {high[1]}. The recorded evaluations differ on that cell.")
    except (KeyError, TypeError, ValueError):
        return None
    return None
