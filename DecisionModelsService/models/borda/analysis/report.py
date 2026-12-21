"""Describe only the frozen, verified positional evidence of the selected run."""
import re

from ..evidence import build_borda_evidence, build_legacy_borda_evidence


def escaped(value):
    return re.sub(r"([!-/:-@\[-\x60{-~])", r"\\\1", " ".join(str(value).split()))


def plain(item):
    return " ".join(item["name"].split())


def named(item):
    return "**" + escaped(item["name"]) + "**"


def evidence_for(context):
    rounds = [r for r in context.get("rounds", []) if isinstance(r, dict) and type(r.get("phase")) is int]
    if not rounds:
        return {"available": False, "reason": "execution_unavailable", "items": []}
    entry = max(rounds, key=lambda r: r["phase"])
    execution = entry.get("execution") or {}
    result = execution.get("result") or {}
    raw = result.get("rawOutput") or {}
    inp = execution.get("input") or {}
    ctx = inp.get("context") or {}
    alternatives, criteria = ctx.get("alternatives"), ctx.get("criteria")
    base = {"sourcePhase": entry["phase"], "available": False, "reason": "unverified_evidence", "items": []}
    def entries_valid(items):
        return (isinstance(items, list) and bool(items)
                and all(isinstance(x, dict) and isinstance(x.get("id"), str) and x["id"]
                        and isinstance(x.get("name"), str) and x["name"].strip() for x in items)
                and len({x["id"] for x in items}) == len(items))
    if not entries_valid(alternatives) or not entries_valid(criteria):
        return base
    directions = [{"benefit": "max", "max": "max", "cost": "min", "min": "min"}.get(
        str(c.get("type")).lower()) for c in criteria]
    stored = raw.get("bordaRanking") if isinstance(raw, dict) else None
    if not isinstance(stored, dict):
        return base
    version = stored.get("version")
    if version not in (1, 2):
        return base
    builder = build_borda_evidence if version == 2 else build_legacy_borda_evidence
    expected = builder(raw, [x["id"] for x in alternatives], [x["id"] for x in criteria], directions)
    if expected is None or stored != expected:
        return base
    ranking = (result.get("standardResult") or {}).get("rankedAlternatives")
    if not isinstance(ranking, list) or len(ranking) != len(alternatives):
        return base
    for rank, (i, row) in enumerate(zip(expected["order"], ranking), 1):
        if (not isinstance(row, dict) or row.get("alternativeId") != alternatives[i]["id"]
                or row.get("name") != alternatives[i]["name"] or row.get("rank") != (expected["ranks"][i] if version == 2 else rank)
                or row.get("score") != expected["scores"][i]):
            return base
    base.update(evidenceVersion=version, status=expected["status"], available=True, reason=None,
                omittedCriteriaCount=len(criteria) - len(expected["retainedCriterionIds"]),
                criteria=[{"id": c["id"], "name": c["name"], "direction": d}
                          for c, d in zip(criteria, directions) if c["id"] in expected["retainedCriterionIds"]])
    if expected["status"] == "criterion-ties":
        matrix = raw["collective_matrix"]
        base["tiedCriteria"] = [c for j, c in enumerate(criteria)
                                if c["id"] in expected["retainedCriterionIds"]
                                and len({row[j] for row in matrix}) < len(matrix)]
    base["items"] = [{"id": a["id"], "name": a["name"], "score": expected["scores"][i],
                      **({"rank": expected["ranks"][i]} if version == 2 else {}),
                      **({"points": expected["points"][i]} if "points" in expected else {})}
                     for i, a in enumerate(alternatives)]
    return base


def analyze_issue(context):
    facts = evidence_for(context)
    if facts.get("evidenceVersion") == 2:
        from .report_v2 import analyze_verified
        return analyze_verified(context, facts)
    cards, sections = [], []
    def add(kind, title, text):
        cards.append({"kind": kind, "title": title, "text": text})
    if not facts["available"]:
        add("evidence", "Saved evidence is limited", "This execution does not verify how criterion positions were assigned.")
        add("method", "How points work", "Borda adds points from criterion positions without criterion weights.")
        add("scope", "Reading the result", "The saved order is shown as recorded. Criterion contributions cannot be established from this evidence.")
        text = "The saved execution does not provide verified criterion positions. Its recorded order remains available, but the contributions cannot be checked."
    elif facts["status"] == "criterion-ties":
        tied_names = ", ".join(plain(c) for c in facts["tiedCriteria"])
        add("criterion-ties", "Equal criterion values", f"Some alternatives have equal collective values on {tied_names}.")
        add("method", "Position-dependent totals", "The recorded totals can change when tied rows are reordered. They do not establish a unique preference between those rows.")
        add("scope", "Reading the result", "The saved order is retained, but a substantive lead cannot be verified from these positions.")
        tied_labels = ", ".join(named(c) for c in facts["tiedCriteria"])
        text = f"Equal collective values occur on {tied_labels}. The provider assigns different positions to equal values, so the recorded totals can depend on row order. The saved order is retained without interpreting it as a verified preference."
        if facts["omittedCriteriaCount"]:
            text += " Constant criteria were left out because at least one criterion varied."
    else:
        items, criteria = facts["items"], facts["criteria"]
        ordered = sorted(items, key=lambda x: -x["score"])
        top = [x for x in ordered if x["score"] == ordered[0]["score"]]
        join = lambda rows: " and ".join(named(x) for x in rows) if len(rows) == 2 else ", ".join(named(x) for x in rows)
        plain_join = lambda rows: " and ".join(plain(x) for x in rows) if len(rows) == 2 else ", ".join(plain(x) for x in rows)
        def criterion_top(item):
            return [c for j, c in enumerate(criteria) if item["points"][j] == len(items)]
        # Select a real contrast in criterion positions, without claiming agreement among experts.
        contrast = next(((a, b) for a in top for b in ordered
                         if a["id"] != b["id"] and a["score"] >= b["score"]
                         and any(x < y for x, y in zip(a["points"], b["points"]))), None)
        if contrast:
            a, b = contrast
            j = next(j for j in range(len(criteria)) if a["points"][j] < b["points"][j])
            ending = "despite the lower total" if a["score"] > b["score"] else "even though their totals are equal"
            add("tradeoff", "A different strength", f"{plain(b)} earns more points than {plain(a)} on {plain(criteria[j])}, {ending}.")
        else:
            a = top[0]
            b = ordered[1]
            c = criteria[0]
            add("pattern", "A criterion position",
                f"On {plain(c)}, {plain(a)} receives {a['points'][0]} points and {plain(b)} receives {b['points'][0]}.")
        if len(top) == len(items):
            add("totals", "Equal totals", "Every alternative received the same total, so the points do not distinguish them.")
        elif len(top) > 1:
            add("totals", "Equal leading totals", f"{plain_join(top)} have the same highest point total. The recorded row order does not break that equality in points.")
        else:
            rival = next(x for x in ordered if x["score"] < top[0]["score"])
            add("totals", "Gap to the next total", f"{plain(top[0])} has {int(top[0]['score'] - rival['score'])} more points than the next distinct total.")
        strengths = criterion_top(top[0]) if len(top) == 1 else []
        if strengths:
            add("strength", "First-place positions", f"{plain(top[0])} has the most points on {plain_join(strengths)}.")
        else:
            first_places = [(c, next(x for x in items if x["points"][j] == len(items)))
                            for j, c in enumerate(criteria)]
            distinct = {x["id"] for _, x in first_places}
            if len(distinct) == 1:
                add("strength", "First-place positions", f"{plain(first_places[0][1])} receives the most points on every retained criterion.")
            else:
                add("strength", "Different first places", "First-place positions are spread across "
                    f"{len(distinct)} alternatives on the retained criteria.")
        text = ("The collective values are distinct on each retained criterion, so their positions can be checked. "
                "Higher benefit values and lower cost values receive more points. Each criterion contributes equally. ")
        if facts["omittedCriteriaCount"]:
            text += "Constant criteria were left out because at least one criterion varied. "
        if len(top) == 1:
            leader = top[0]
            rival = next(x for x in ordered if x["score"] < leader["score"])
            ahead = [c for j, c in enumerate(criteria) if leader["points"][j] > rival["points"][j]]
            behind = [c for j, c in enumerate(criteria) if leader["points"][j] < rival["points"][j]]
            if ahead and behind:
                text += (f"{named(leader)} earns more points than {named(rival)} on {join(ahead)}, "
                         f"while {named(rival)} earns more on {join(behind)}. ")
            else:
                text += f"{named(leader)} earns more points than {named(rival)} on every retained criterion. "
            text += (f"The difference is {int(leader['score'] - rival['score'])} points. "
                     "The size of a raw evaluation gap does not add points once the positions are fixed.")
        elif len(top) < len(items):
            text += f"{join(top)} share the highest point total. The recorded row order does not break that equality in points."
        else:
            text += "All alternatives have equal totals, so the points leave the choice open."
        sections = [{"id": "borda-points", "title": "Points by criterion", "order": 0,
                     "description": "Compare the points earned on each retained criterion.",
                     "visualizations": [{"key": "borda-criterion-points", "type": "heatmap",
                         "title": "Criterion position points", "description": "Each cell shows positional points.",
                         "scale": {"min": 1, "max": len(items), "valuePrecision": 0},
                         "data": {"rows": [{"key": x["id"], "label": x["name"]} for x in items],
                                  "columns": [{"key": c["id"], "label": c["name"]} for c in criteria],
                                  "values": [x["points"] for x in items]}}]}]
    return {"facts": {**facts, "keyFindings": cards, "interpretationFormat": "borda-report-v1"},
            "interpretation": text,
            "sections": sections, "visualizations": [v for s in sections for v in s["visualizations"]]}
