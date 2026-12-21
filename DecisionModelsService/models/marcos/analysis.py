"""Explain only the verified, ID-keyed MARCOS execution."""
from fractions import Fraction

from models.numeric_analysis_text import named
from models.shared_numeric_analysis import expert_contrast
from models.shared_numeric_values import collective_exact
from schemas.model_requests import GenericModelExecutionRequest
from .input import marcos_input
from .numeric_contract import VARIANT
from .run import calculate_evidence


def verified(context):
    rounds = [r for r in context.get("rounds", []) if isinstance(r, dict) and type(r.get("phase")) is int]
    if not rounds:
        return None
    r = max(rounds, key=lambda x: x["phase"])
    execution = r.get("execution") or {}
    result = execution.get("result") or {}
    raw = result.get("rawOutput") or {}
    e = raw.get("marcosRanking") or {}
    if e.get("version") != 1 or e.get("variant") != VARIANT:
        return None
    try:
        request = GenericModelExecutionRequest.model_validate(execution["input"])
        source = marcos_input(request)
        expected = calculate_evidence(collective_exact(source["matrices"]), source["weights"],
            source["criterion_directions"], source["alternative_ids"], source["criterion_ids"])
        if any(raw.get(k) != v for k, v in expected.items()):
            return None
        rows = (result.get("standardResult") or {}).get("rankedAlternatives")
        e = expected["marcosRanking"]
        if not isinstance(rows, list) or len(rows) != len(source["alternative_ids"]):
            return None
        for row, i in zip(rows, expected["collective_ranking"]):
            if (row.get("alternativeId") != source["alternative_ids"][i]
                    or row.get("name") != source["alternative_names"][i]
                    or row.get("rank") != e["ranks"][i] or row.get("score") != expected["collective_scores"][i]):
                return None
        return {"sourcePhase": r["phase"], "attemptId": execution.get("attemptId"), "raw": expected,
            "request": request,
            "alternatives": [{"id": a, "name": n} for a, n in zip(source["alternative_ids"], source["alternative_names"])],
            "criteria": [{"id": c["id"], "name": c["name"], "direction": d, "weight": float(w)}
                for c, d, w in zip(request.context["criteria"], source["criterion_directions"], source["weights"])]}
    except (ValueError, KeyError, TypeError, ArithmeticError):
        return None


def analyze_issue(context):
    data = verified(context)
    if not data:
        cards = [
            {"kind": "evidence", "title": "Saved evidence is limited", "text": "The stored result does not verify the two references."},
            {"kind": "scope", "title": "Recorded order", "text": "The saved ranking remains available as recorded."},
            {"kind": "limits", "title": "Sensitivity unavailable", "text": "The stored evidence cannot establish changes to the references."}]
        return {"facts": {"available": False, "interpretationFormat": "marcos-report-v1", "keyFindings": cards},
            "interpretation": "The saved execution does not provide verified reference contributions. Its recorded ranking remains available.",
            "sections": [], "visualizations": []}
    raw, alts, criteria = data["raw"], data["alternatives"], data["criteria"]
    e, u = raw["marcosRanking"], raw["marcosUtilities"]
    order, ranks, retained = raw["collective_ranking"], e["ranks"], u["retainedIndices"]
    x = [[Fraction(v) for v in row] for row in e["exactMatrix"]]
    criteria = [{**c, "state": u["criterionStates"][j]} for j, c in enumerate(criteria)]
    items = [{**alts[i], "rank": ranks[i], "score": raw["collective_scores"][i]} for i in order]
    cards, paragraphs, charts = [], [], []

    def add(kind, title, text):
        cards.append({"kind": kind, "title": title, "text": text})

    def alt(i):
        return named(alts[i])

    def crit(j):
        return named(criteria[j])

    def plain_alt(i):
        return alts[i]["name"]

    def plain_crit(j):
        return criteria[j]["name"]

    if not any(c["state"] == "active" for c in criteria):
        j = retained[0]
        add("variation", "A shared evaluation", f"All alternatives have the same recorded value on {plain_crit(j)}.")
        add("reference", "Coincident references", "The retained ideal and anti-ideal have the same values.")
        add("scale", "Shared utility", "The defined utility is two thirds." if u["scaleDefined"]
            else "The DSS records two thirds as a neutral convention for the undefined flat scale.")
        paragraphs.append("The positive-weight criteria do not distinguish these alternatives. The ideal and anti-ideal coincide on the retained criteria, so the result identifies no preferred option.")
        if not u["scaleDefined"]:
            paragraphs.append("A retained criterion cannot be normalized on this flat input. The DSS uses two thirds as a neutral convention. The reference ratios are unavailable.")
    else:
        top = order[0]
        active = retained
        ideal = [max(row[j] for row in x) if criteria[j]["direction"] == "max" else min(row[j] for row in x) for j in active]
        missed = [j for j, v in zip(active, ideal) if x[top][j] != v]
        matched = [j for j in active if j not in missed]
        lead_count = sum(r == 1 for r in ranks)
        subject = f"One of the tied leaders, {alt(top)}," if 1 < lead_count < len(alts) else (
            f"{alt(top)}" if lead_count == 1 else f"For example, {alt(top)}")
        plain_subject = (f"One of the tied leaders, {plain_alt(top)}," if 1 < lead_count < len(alts) else
                         plain_alt(top) if lead_count == 1 else f"For example, {plain_alt(top)}")
        if missed:
            add("ideal", "An incomplete ideal match", f"{plain_subject} falls short of the observed ideal on {', '.join(plain_crit(j) for j in missed)}.")
            paragraphs.append(f"{subject} does not match the observed ideal on {', '.join(crit(j) for j in missed)}. "
                + (f"It matches the best observed value on {', '.join(crit(j) for j in matched)}." if matched
                   else "Its overall position combines smaller contributions across the retained criteria."))
        else:
            add("ideal", "An observed ideal match", f"{plain_subject} matches the best observed values on every retained criterion.")
            paragraphs.append(f"{subject} matches the ideal on every retained criterion. The ideal combines the best observed value from each criterion.")
        def difference(i, k, j):
            return (x[i][j] - x[k][j]) * (1 if criteria[j]["direction"] == "max" else -1)
        other = next((i for i in order if i != top and any(difference(top, i, j) > 0 for j in active)
                      and any(difference(top, i, j) < 0 for j in active)), None)
        if other is not None:
            better = min((j for j in active if difference(top, other, j) > 0), key=lambda j: criteria[j]["id"])
            worse = min((j for j in active if difference(top, other, j) < 0), key=lambda j: criteria[j]["id"])
            add("tradeoff", "A criterion trade-off", f"{plain_alt(top)} is stronger on {plain_crit(better)}, while {plain_alt(other)} is stronger on {plain_crit(worse)}.")
            paragraphs.append(f"Compared with {alt(other)}, {alt(top)} has an advantage on {crit(better)}, while {alt(other)} performs better on {crit(worse)}. "
                "The weighted contributions show how these differences offset one another.")
        else:
            j = min(active, key=lambda j: (-Fraction(str(criteria[j]["weight"])), criteria[j]["id"]))
            low = min(range(len(alts)), key=lambda i: (x[i][j], alts[i]["id"]))
            high = min(range(len(alts)), key=lambda i: (-x[i][j], alts[i]["id"]))
            add("range", "A visible contrast", f"{plain_alt(low)} and {plain_alt(high)} have different recorded values on {plain_crit(j)}.")
            paragraphs.append(f"On {crit(j)}, {alt(low)} and {alt(high)} define the observed range. "
                "The direction of preference determines which end contributes more.")
        if not Fraction(u["exactAntiIdealTotal"]):
            add("reference", "Zero anti-ideal utility", "The anti-ideal ratio is undefined. The scores use the continuous extension.")
            paragraphs.append("The anti-ideal has zero weighted utility. Its ratio is undefined, so the scores use the continuous extension. No finite anti-ideal ratio can be read from this result.")
        else:
            anti = [min(row[j] for row in x) if criteria[j]["direction"] == "max" else max(row[j] for row in x)
                    for j in active]
            matches = [i for i in order if all(x[i][j] == v for j, v in zip(active, anti))]
            if matches:
                add("reference", "An observed anti-ideal match", f"{', '.join(plain_alt(i) for i in matches)} {'matches' if len(matches) == 1 else 'match'} the least favorable observed values on every retained criterion.")
            else:
                add("reference", "An unattained anti-ideal", "No alternative combines the least favorable observed values on every retained criterion.")
        paragraphs.append("The ideal and anti-ideal combine criterion values from the observed set. Either may coincide with a real alternative, but neither is necessarily attainable as a whole. "
            "The two utility ratios share the same alternative total and the same reference values. They do not provide independent evidence or Euclidean distances.")
        if u["scaleDefined"]:
            # Reference rows are explicitly distinguished from actual alternatives.
            ref_ids = []
            for label in ("ideal", "anti-ideal"):
                key = "__marcos_" + label + "__"
                while key in e["alternativeIds"] or key in ref_ids:
                    key += "_"
                ref_ids.append(key)
            charts.append({"key": "marcos-weighted-contributions", "type": "bar", "title": "Weighted reference contributions",
                "orientation": "horizontal", "stacked": True,
                "xAxis": {"label": "Weighted normalized utility", "min": 0}, "yAxis": {"label": "Alternative or reference"},
                "data": {"categories": [alts[i]["name"] for i in order] + ["Observed ideal", "Observed anti-ideal"],
                    "categoryIds": [alts[i]["id"] for i in order] + ref_ids,
                    "series": [{"key": criteria[j]["id"], "label": criteria[j]["name"],
                        "values": [u["weightedMatrix"][i][k] for i in order] + [u["idealWeighted"][k], u["antiIdealWeighted"][k]]}
                        for k, j in enumerate(retained)]}})
        if e["status"] == "no-discrimination":
            paragraphs.insert(0, "The weighted totals are equal across the alternatives, even where their criterion profiles differ. No preferred option follows from this result.")
        elif e["status"] == "shared-lead":
            paragraphs.insert(0, f"{', '.join(alt(i) for i in order if ranks[i] == 1)} share the leading score. Their profiles can still differ.")
        if len(retained) < len(criteria):
            paragraphs.append("Constant and zero-weight criteria are excluded from the calculation. The remaining weights keep their recorded values.")
    contrast = expert_contrast(data)
    if contrast:
        paragraphs.append(contrast)
    facts = {"available": True, "sourcePhase": data["sourcePhase"], "attemptId": data["attemptId"],
        "status": e["status"], "items": items, "criteria": criteria, "scaleDefined": u["scaleDefined"],
        "interpretationFormat": "marcos-report-v1", "keyFindings": cards}
    sections = [{"id": "marcos-contributions", "title": "Contributions to the references", "order": 0,
        "description": "", "visualizations": charts}] if charts else []
    return {"facts": facts, "interpretation": "\n\n".join(paragraphs), "sections": sections, "visualizations": charts}
