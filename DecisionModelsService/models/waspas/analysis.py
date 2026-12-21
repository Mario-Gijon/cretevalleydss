"""Present the persisted, versioned WASPAS components and their trade-offs."""
from decimal import Decimal, localcontext
from fractions import Fraction

from models.numeric_analysis_text import named
from models.shared_numeric_analysis import expert_contrast
from services.results_analysis.visualization_contract import descriptor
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
        return {"facts": {"available": False, "interpretationFormat": "waspas-report-v1", "keyFindings": [],
                          "keyFindingsVersion": 1},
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
    cards, charts = [], []
    weight_notes, trade_notes, balance_notes, limits = [], [], [], []
    def add(kind, title, text):
        if len(cards) < 3 and not any(card["text"] == text for card in cards):
            cards.append({"kind": kind, "title": title, "text": text})
    def name(i):
        return named(alts[i])
    def display_number(value):
        return f"{value:.2f}" if abs(value - round(value, 2)) <= 1e-12 else f"{value:.6g}"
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
        limits.append("The positive-weight criteria do not distinguish these alternatives. Their ranges cannot be normalized, so the DSS records one for both components as a neutral convention. No preferred option follows from this result.")
    else:
        weights = ", ".join(f"{named(criteria[j])} {display_number(criteria[j]['weight'])}" for j in active)
        weight_notes.append(f"The retained criterion weights are {weights}. The balance is λ = {display_number(e['lambda'])}, "
            "which gives the weighted sum that share of the blend and the product the remainder.")
        i = order[0]
        if leadership_changes:
            add("balance", "Different leaders at the endpoints",
                f"The weighted product favors {leader_names(product_leaders)}. The weighted sum favors {leader_names(sum_leaders)}.")
            balance_notes.append(f"With the recorded weights, the product favors {', '.join(name(k) for k in product_leaders.values())}, "
                f"while the sum favors {', '.join(name(k) for k in sum_leaders.values())}. "
                "The balance setting determines how the two scores are combined.")
        diff = max(range(len(alts)), key=lambda k: (abs(sums[k] - products[k]), alts[k]["id"]))
        gap = sums[diff] - products[diff]
        # Component differences alone do not establish an important decision finding.
        # Pick an actual criterion trade-off where one exists.
        other = next((k for k in order if k != i and
            any((x[i][j]-x[k][j]) * (1 if e["directions"][j] == "max" else -1) > 0 for j in active) and
            any((x[i][j]-x[k][j]) * (1 if e["directions"][j] == "max" else -1) < 0 for j in active)), None)
        if other is not None:
            better = sorted((j for j in active if (x[i][j]-x[other][j]) * (1 if e["directions"][j] == "max" else -1) > 0), key=lambda j: criteria[j]["id"])
            worse = sorted((j for j in active if (x[i][j]-x[other][j]) * (1 if e["directions"][j] == "max" else -1) < 0), key=lambda j: criteria[j]["id"])
            add("tradeoff", "A criterion trade-off", f"{alts[i]['name']} is stronger than {alts[other]['name']} on {', '.join(criteria[j]['name'] for j in better)}, while {alts[other]['name']} is stronger on {', '.join(criteria[j]['name'] for j in worse)}.")
            trade_notes.append(f"{name(i)} performs better than {name(other)} on {', '.join(named(criteria[j]) for j in better)}, while {name(other)} performs better on {', '.join(named(criteria[j]) for j in worse)}. These differences enter both the additive and multiplicative components.")
        else:
            j = min(active, key=lambda j: criteria[j]["id"])
            low = min(range(len(alts)), key=lambda k: (x[k][j], alts[k]["id"]))
            high = min(range(len(alts)), key=lambda k: (-x[k][j], alts[k]["id"]))
            trade_notes.append(f"{named(criteria[j])} spans the recorded values of {name(low)} and {name(high)}. The range is oriented so that better performance has a higher normalized value.")
        if e["status"] != "no-discrimination":
            # Explain only the additive component using its actual weighted terms.
            terms = [(Decimal(str(c["normalizedMatrix"][i][k])) * Decimal(str(criteria[k]["weight"])), k) for k in active]
            contribution, k = max(terms, key=lambda pair: (pair[0], criteria[pair[1]]["id"]))
            trade_notes.append(f"In the weighted sum for {name(i)}, {named(criteria[k])} contributes approximately {display_number(float(contribution))}. "
                "Each additive contribution is its normalized value multiplied by its recorded weight. "
                "The product combines powers across criteria, so this additive term does not explain the product on its own.")
            comparator = next((k for k in order if ranks[k] != ranks[i]), None)
            if comparator is not None:
                normalized = [[Fraction(v) if v is not None else None for v in row] for row in c["exactNormalizedMatrix"]]
                differences = [(Fraction(str(criteria[j]["weight"])) * (normalized[i][j] - normalized[comparator][j]), j) for j in active]
                delta, j = max(differences, key=lambda pair: (abs(pair[0]), criteria[pair[1]]["id"]))
                if delta:
                    direction = "higher" if delta > 0 else "lower"
                    add("contribution", "Largest difference in the sum",
                        f"On {criteria[j]['name']}, the weighted contribution for {alts[i]['name']} is "
                        f"{display_number(float(abs(delta)))} {direction} than for {alts[comparator]['name']}.")
        if len(order) > 1 and e["status"] != "no-discrimination":
            second = next((k for k in order if ranks[k] != ranks[i]), None)
            if second is not None:
                delta = Decimal(e["scoreDecimals"][i]) - Decimal(e["scoreDecimals"][second])
                if 0 < delta < Decimal(".01"):
                    balance_notes.append(f"The combined score for {name(i)} exceeds that of {name(second)} by a positive gap below 0.01. "
                        "Rounding to two decimals can hide the difference.")
        balance_notes.append(f"The weighted sum and product for {name(diff)} are {'different' if abs(gap) > Decimal('1e-28') else 'equal within the DSS tolerance'}. "
            "The sum adds weighted values and the product combines their weighted powers. The balance setting mixes these two results.")
        if abs(c["effectiveWeight"] - sum(v["weight"] for v in criteria)) > 1e-12:
            limits.append("Constant criteria were removed without rescaling the remaining weights. The retained weights therefore need not sum to one.")
        charts.append({"key": "waspas-components", "type": "bar", "title": "Sum, product and combined score",
            "orientation": "horizontal", "xAxis": {"label": "WASPAS score", "min": 0}, "yAxis": {"label": "Alternative"},
            "data": {"categories": [alts[i]["name"] for i in order], "categoryIds": [alts[i]["id"] for i in order],
                "series": [{"key": key, "label": label, "values": [c[key][i] for i in order]}
                           for key, label in (("wsm", "Weighted sum"), ("wpm", "Weighted product"), ("combined", "Combined"))]}})
        charts.append({"key": "waspas-normalized-profile", "type": "heatmap", "title": "Range-normalized profiles",
            "scale": {"kind": "sequential", "min": 1, "max": 2, "valuePrecision": 4, "displayDecimals": 2},
            "data": {"rows": [{"key": alts[i]["id"], "label": alts[i]["name"]} for i in order],
                "columns": [{"key": criteria[j]["id"], "label": criteria[j]["name"],
                             "direction": criteria[j]["direction"]} for j in active],
                "values": [[c["normalizedMatrix"][i][j] for j in active] for i in order]}})
        limits.append("The normalization uses the observed range for each retained criterion. The values and scores depend on this set of alternatives and the recorded weights. They do not measure a fraction of requirements met.")
    if active and leadership_changes:
        balance_notes.append("The endpoint comparison holds weights fixed. It does not establish a recorded intermediate execution or a change in criterion weights.")
        with localcontext() as ctx:
            ctx.prec = PRECISION
            for a in product_leaders.values():
                for b in sum_leaders.values():
                    start, end = products[a] - products[b], sums[a] - sums[b]
                    if start * end < 0:
                        crossing = start / (start - end)
                        balance_notes.append(f"The score lines for {name(a)} and {name(b)} meet analytically at approximately λ = {crossing:.2f}. "
                            "This is a calculated crossing for fixed weights, not a recorded intermediate run.")
                        break
                else:
                    continue
                break
    if not cards and e["status"] == "no-discrimination":
        add("variation", "No combined difference", "The recorded combined scores do not distinguish the alternatives.")
    contrast = expert_contrast(data)
    if contrast:
        weight_notes.append(contrast)
    paragraphs = []
    for heading, notes in (("Recorded weights", weight_notes), ("Criterion trade-offs", trade_notes),
                           ("Balance and sensitivity", balance_notes), ("Scope and limits", limits)):
        if notes:
            paragraphs.append(f"#### {heading}")
            paragraphs.extend(notes)
    facts = {"available": True, "sourcePhase": data["sourcePhase"], "attemptId": data["attemptId"],
        "status": e["status"], "items": items, "criteria": criteria, "lambda": e["lambda"],
        "scaleDefined": c["scaleDefined"], "effectiveWeight": c["effectiveWeight"],
        "analysisCapabilities": ["affineBalanceSensitivityV1", "rangeWeightSensitivityV1"],
        "interpretationPresentation": "verifiedMarkdownV1",
        "interpretationFormat": "waspas-report-v1", "keyFindingsVersion": 1, "keyFindings": cards}
    charts = [descriptor(key=chart["key"], stage="alternativeEvaluation", type=chart["type"], title=chart["title"],
        description=("Compare the weighted sum, weighted product and their blend at the recorded balance."
                     if chart["type"] == "bar" else "Compare each alternative within each criterion's observed range."),
        data=chart["data"], scale=chart.get("scale", {"kind": "score", "min": 0}),
        info={"details": "Values depend on the recorded alternatives and weights."},
        **{k: v for k, v in chart.items() if k not in {"key", "type", "title", "data", "scale"}})
        for chart in charts]
    sections = [{"id": "waspas-components", "title": "WASPAS components", "order": 0,
        "description": "", "visualizations": charts}] if charts else []
    return {"facts": facts, "interpretation": "\n\n".join(paragraphs), "sections": sections, "visualizations": charts}
