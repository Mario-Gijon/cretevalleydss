"""Present the persisted, versioned WASPAS components and their trade-offs."""
from decimal import Decimal, localcontext
from fractions import Fraction

from models.numeric_analysis_text import named
from models.shared_numeric_analysis import expert_contrast
from schemas.model_requests import GenericModelExecutionRequest
from .input import waspas_input
from .run import calculate_evidence, collective_weighted
from .numeric_contract import PRECISION, VARIANT, rank_scores


def verified(context):
    rounds = [r for r in context.get("rounds", []) if isinstance(r, dict) and type(r.get("phase")) is int]
    if not rounds:
        return None
    r = max(rounds, key=lambda x: x["phase"])
    execution = r.get("execution") or {}
    result = execution.get("result") or {}
    raw = result.get("rawOutput") or {}
    if (raw.get("waspasRanking") or {}).get("version") != 1 or raw["waspasRanking"].get("variant") != VARIANT:
        return None
    try:
        request = GenericModelExecutionRequest.model_validate(execution["input"])
        source = waspas_input(request)
        expected = calculate_evidence(collective_weighted(source["matrices"], source["expert_weights"]),
            source["weights"], source["criterion_directions"], source["alternative_ids"], source["criterion_ids"],
            source["lambda_value"])
        if any(raw.get(k) != v for k, v in expected.items()):
            return None
        rows = (result.get("standardResult") or {}).get("rankedAlternatives")
        e = raw["waspasRanking"]
        if not isinstance(rows, list) or len(rows) != len(source["alternative_ids"]):
            return None
        for row, i in zip(rows, raw["collective_ranking"]):
            if (row.get("alternativeId") != source["alternative_ids"][i] or row.get("name") != source["alternative_names"][i]
                    or row.get("rank") != e["ranks"][i] or row.get("score") != raw["collective_scores"][i]):
                return None
        return {"sourcePhase": r["phase"], "attemptId": execution.get("attemptId"), "raw": raw, "request": request,
            "alternatives": [{"id": a, "name": n} for a, n in zip(source["alternative_ids"], source["alternative_names"])],
            "criteria": [{"id": c["id"], "name": c["name"], "direction": d, "weight": float(w)}
                for c, d, w in zip(request.context["criteria"], source["criterion_directions"], source["weights"])]}
    except (ValueError, KeyError, TypeError, ArithmeticError):
        return None


def analyze_issue(context):
    data = verified(context)
    if not data:
        cards = [
            {"kind": "evidence", "title": "Saved evidence is limited", "text": "The stored result does not verify the sum and product components."},
            {"kind": "scope", "title": "Recorded order", "text": "The saved ranking remains available as recorded."},
            {"kind": "limits", "title": "Sensitivity unavailable", "text": "Changes to the balance or weights cannot be established from this evidence."}]
        return {"facts": {"available": False, "interpretationFormat": "waspas-report-v1", "keyFindings": cards},
            "interpretation": "The saved execution does not provide verified sum and product components. Its recorded ranking remains available.",
            "sections": [], "visualizations": []}
    raw, alts, criteria = data["raw"], data["alternatives"], data["criteria"]
    e, c = raw["waspasRanking"], raw["waspasComponents"]
    order, ranks = raw["collective_ranking"], e["ranks"]
    criteria = [{**v, "state": c["criterionStates"][j],
                 "varying": c["normalizedMatrix"][0][j] is not None} for j, v in enumerate(criteria)]
    active = c["retainedIndices"]
    x = [[Fraction(v) for v in row] for row in e["exactMatrix"]]
    sums = [Decimal(v) for v in c["wsmDecimals"]]
    products = [Decimal(v) for v in c["wpmDecimals"]]
    items = [{**alts[i], "rank": ranks[i], "score": raw["collective_scores"][i],
              "wsm": c["wsm"][i], "wpm": c["wpm"][i]} for i in order]
    cards, paragraphs, charts = [], [], []
    def add(kind, title, text):
        cards.append({"kind": kind, "title": title, "text": text})
    def name(i):
        return named(alts[i])
    def endpoint_leaders(values):
        with localcontext() as ctx:
            ctx.prec = PRECISION
            groups, _, _ = rank_scores(values, e["alternativeIds"])
        return {alts[i]["id"]: i for i in groups[0]} if len(groups) > 1 else {}
    product_leaders, sum_leaders = endpoint_leaders(products), endpoint_leaders(sums)
    leadership_changes = bool(product_leaders and sum_leaders and product_leaders.keys() != sum_leaders.keys())
    def leader_names(group):
        return ", ".join(alts[i]["name"] for i in group.values())
    if not active:
        add("variation", "No weighted difference", "No positive-weight criterion has a varying range.")
        add("scale", "Neutral convention", "The DSS records one for both components when no weighted range is defined.")
        j = next(j for j, v in enumerate(criteria) if v["weight"] > 0)
        add("criterion", "A constant criterion", f"Every alternative has the same recorded value on {criteria[j]['name']}.")
        paragraphs.append("The positive-weight criteria do not distinguish these alternatives. Their ranges cannot be normalized, so the DSS records one for both components as a neutral convention. No preferred option follows from this result.")
    else:
        i = order[0]
        j = max(active, key=lambda j: (Fraction(str(criteria[j]["weight"])), criteria[j]["id"]))
        if leadership_changes:
            add("balance", "Different leaders at the endpoints",
                f"The weighted product favors {leader_names(product_leaders)}. The weighted sum favors {leader_names(sum_leaders)}.")
            paragraphs.append(f"With the recorded weights, the product favors {', '.join(name(k) for k in product_leaders.values())}, "
                f"while the sum favors {', '.join(name(k) for k in sum_leaders.values())}. "
                "The balance setting determines how the two scores are combined.")
        else:
            add("weight", "A prominent criterion", f"{criteria[j]['name']} has the largest recorded weight among the varying criteria.")
        diff = max(range(len(alts)), key=lambda k: (abs(sums[k] - products[k]), alts[k]["id"]))
        gap = sums[diff] - products[diff]
        if abs(gap) > Decimal("1e-28"):
            relation = "higher" if gap > 0 else "lower"
            add("components", "A component difference", f"For {alts[diff]['name']}, the weighted sum is {relation} than the weighted product.")
        else:
            add("components", "Matching components", f"For {alts[diff]['name']}, the weighted sum and product agree within the DSS tolerance.")
        # Pick an actual criterion trade-off where one exists.
        other = next((k for k in order if k != i and
            any((x[i][j]-x[k][j]) * (1 if e["directions"][j] == "max" else -1) > 0 for j in active) and
            any((x[i][j]-x[k][j]) * (1 if e["directions"][j] == "max" else -1) < 0 for j in active)), None)
        if other is not None:
            better = min((j for j in active if (x[i][j]-x[other][j]) * (1 if e["directions"][j] == "max" else -1) > 0), key=lambda j: criteria[j]["id"])
            worse = min((j for j in active if (x[i][j]-x[other][j]) * (1 if e["directions"][j] == "max" else -1) < 0), key=lambda j: criteria[j]["id"])
            add("tradeoff", "A criterion trade-off", f"{alts[i]['name']} is stronger than {alts[other]['name']} on {criteria[better]['name']}, while {alts[other]['name']} is stronger on {criteria[worse]['name']}.")
            paragraphs.append(f"{name(i)} performs better than {name(other)} on {named(criteria[better])}, while {name(other)} performs better on {named(criteria[worse])}. These differences enter both the additive and multiplicative components.")
        else:
            j = min(active, key=lambda j: criteria[j]["id"])
            low = min(range(len(alts)), key=lambda k: (x[k][j], alts[k]["id"]))
            high = min(range(len(alts)), key=lambda k: (-x[k][j], alts[k]["id"]))
            add("range", "An observed range", f"{alts[low]['name']} and {alts[high]['name']} define the observed range for {criteria[j]['name']}.")
            paragraphs.append(f"{named(criteria[j])} spans the recorded values of {name(low)} and {name(high)}. The range is oriented so that better performance has a higher normalized value.")
        paragraphs.append(f"The weighted sum and product for {name(diff)} are {'different' if abs(gap) > Decimal('1e-28') else 'equal within the DSS tolerance'}. "
            "The sum adds weighted values and the product combines their weighted powers. The balance setting mixes these two results.")
        if abs(c["effectiveWeight"] - sum(v["weight"] for v in criteria)) > 1e-12:
            paragraphs.append("Constant criteria were removed without rescaling the remaining weights. The retained weights therefore need not sum to one.")
        charts.append({"key": "waspas-components", "type": "bar", "title": "Sum, product and combined score",
            "orientation": "horizontal", "xAxis": {"label": "WASPAS score", "min": 0}, "yAxis": {"label": "Alternative"},
            "data": {"categories": [alts[i]["name"] for i in order], "categoryIds": [alts[i]["id"] for i in order],
                "series": [{"key": key, "label": label, "values": [c[key][i] for i in order]}
                           for key, label in (("wsm", "Weighted sum"), ("wpm", "Weighted product"), ("combined", "Combined"))]}})
        charts.append({"key": "waspas-normalized-profile", "type": "heatmap", "title": "Range-normalized profiles",
            "scale": {"kind": "sequential", "min": 1, "max": 2, "valuePrecision": 4},
            "data": {"rows": [{"key": alts[i]["id"], "label": alts[i]["name"]} for i in order],
                "columns": [{"key": criteria[j]["id"], "label": criteria[j]["name"],
                             "direction": criteria[j]["direction"]} for j in active],
                "values": [[c["normalizedMatrix"][i][j] for j in active] for i in order]}})
        paragraphs.append("The normalization uses the observed range for each retained criterion. The values and scores depend on this set of alternatives and the recorded weights. They do not measure a fraction of requirements met.")
    contrast = expert_contrast(data)
    if contrast:
        paragraphs.append(contrast)
    facts = {"available": True, "sourcePhase": data["sourcePhase"], "attemptId": data["attemptId"],
        "status": e["status"], "items": items, "criteria": criteria, "lambda": e["lambda"],
        "scaleDefined": c["scaleDefined"], "effectiveWeight": c["effectiveWeight"],
        "interpretationFormat": "waspas-report-v1", "keyFindings": cards}
    sections = [{"id": "waspas-components", "title": "WASPAS components", "order": 0,
        "description": "", "visualizations": charts}] if charts else []
    return {"facts": facts, "interpretation": "\n\n".join(paragraphs), "sections": sections, "visualizations": charts}
