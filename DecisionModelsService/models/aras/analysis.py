"""Explain the verified ARAS snapshot and its observed ideal."""
from fractions import Fraction
import re

from models.shared_numeric_analysis import expert_contrast
from models.numeric_analysis_text import named
from models.shared_numeric_values import collective_exact
from schemas.model_requests import GenericModelExecutionRequest
from .input import aras_input
from .numeric_contract import normalized_contributions
from .run import calculate_evidence


def verified(context):
    rounds = [r for r in context.get("rounds", []) if isinstance(r, dict) and type(r.get("phase")) is int]
    if not rounds:
        return None
    r = max(rounds, key=lambda x: x["phase"])
    execution = r.get("execution")
    if not isinstance(execution, dict):
        return None
    result = execution.get("result")
    if not isinstance(result, dict):
        return None
    raw = result.get("rawOutput")
    if (not isinstance(raw, dict) or not isinstance(raw.get("arasRanking"), dict)
            or type(raw["arasRanking"].get("version")) is not int or raw["arasRanking"]["version"] != 1):
        return None
    try:
        request = GenericModelExecutionRequest.model_validate(execution["input"])
        source = aras_input(request)
        expected = calculate_evidence(collective_exact(source["matrices"]), source["weights"],
            source["criterion_directions"], source["alternative_ids"], source["criterion_ids"])
        if any(raw.get(k) != v for k, v in expected.items()):
            return None
        standard = result.get("standardResult")
        if not isinstance(standard, dict):
            return None
        rows = standard.get("rankedAlternatives")
        e = expected["arasRanking"]
        if not isinstance(rows, list) or len(rows) != len(source["alternative_ids"]):
            return None
        for row, i in zip(rows, expected["collective_ranking"]):
            if (not isinstance(row, dict) or row.get("alternativeId") != source["alternative_ids"][i]
                    or row.get("name") != source["alternative_names"][i]
                    or row.get("rank") != e["ranks"][i] or row.get("score") != expected["collective_scores"][i]):
                return None
        criteria = (request.context or {})["criteria"]
        return {"sourcePhase": r["phase"], "attemptId": execution.get("attemptId"), "raw": expected,
                "request": request, "exactWeights": source["weights"],
                "alternatives": [{"id": a, "name": n} for a, n in zip(source["alternative_ids"], source["alternative_names"])],
                "criteria": [{"id": c["id"], "name": c["name"], "direction": d, "weight": float(w)}
                             for c, d, w in zip(criteria, source["criterion_directions"], source["weights"])]}
    except (ValueError, KeyError, TypeError, ArithmeticError):
        return None


def analyze_issue(context):
    data = verified(context)
    metadata = {"interpretationFormat": "aras-report-v1", "keyFindingsVersion": 1,
                "interpretationPresentation": "verifiedMarkdownV1", "interpretationScope": "execution"}
    if not data:
        phases = [r["phase"] for r in context.get("rounds", [])
                  if isinstance(r, dict) and type(r.get("phase")) is int]
        return {"facts": {**metadata, "available": False, "sourcePhase": max(phases, default=None), "keyFindings": []},
                "interpretation": "The saved execution does not provide verified contributions to the ideal. Its recorded ranking remains available.",
                "sections": [], "visualizations": []}

    raw, alts, criteria = data["raw"], data["alternatives"], data["criteria"]
    e, u = raw["arasRanking"], raw["arasUtilities"]
    order, ranks = raw["collective_ranking"], e["ranks"]
    retained = u["retainedIndices"]
    matrix = [[Fraction(v) for v in row] for row in e["exactMatrix"]]
    scores = [Fraction(v) for v in e["exactScores"]]
    criteria = [{**c, "state": u["criterionStates"][j]} for j, c in enumerate(criteria)]
    items = [{**alts[i], "rank": ranks[i], "score": float(scores[i])} for i in order]
    cards, paragraphs, charts = [], [], []

    def add(kind, title, text):
        cards.append({"kind": kind, "title": title, "text": text})

    def names(indices):
        labels = [named(alts[i]) for i in indices[:3]]
        if len(indices) > 3:
            return ", ".join(labels) + f", and {len(indices) - 3} others"
        return " and ".join(labels) if len(labels) == 2 else ", ".join(labels)

    def plain(item):
        return " ".join(item["name"].split())

    active = [j for j, c in enumerate(criteria) if c["state"] == "active"]
    if len(alts) == 1:
        paragraphs.append("Only one alternative is recorded, so the criteria cannot distinguish between alternatives.")
    elif not active:
        add("variation", "No weighted difference", "No positive-weight criterion distinguishes the alternatives.")
        paragraphs.append("The weighted criteria do not distinguish these alternatives. All share the same position, with no preferred option identified.")
    elif e["status"] == "no-discrimination":
        add("balance", "Equal utility", "Different criterion profiles produce the same weighted utility.")
        paragraphs.append("The criterion profiles differ, but their weighted contributions add up to the same utility. No preferred option follows from this result.")
        j = min(active, key=lambda j: criteria[j]["id"])
        low = min(order, key=lambda i: (matrix[i][j], alts[i]["id"]))
        high = min(order, key=lambda i: (-matrix[i][j], alts[i]["id"]))
        add("variation", "Different evaluations", f"{plain(alts[low])} and {plain(alts[high])} have different evaluations on {plain(criteria[j])}.")
        paragraphs.append(f"On {named(criteria[j])}, {named(alts[low])} and {named(alts[high])} have different recorded collective values.")
        add("ideal", "Observed ideal", "No alternative matches the observed ideal on every varying criterion.")
        paragraphs.append("The observed ideal combines the best recorded values and need not be feasible. The utility ratio is relative to that reference and is not a probability.")
    else:
        ideal = [max(row[j] for row in matrix) if criteria[j]["direction"] == "max" else min(row[j] for row in matrix)
                 for j in range(len(criteria))]
        _, weighted, _, ideal_w, _, _ = normalized_contributions(
            matrix, data["exactWeights"], [c["direction"] for c in criteria], retained, ideal)
        leaders = [i for i in order if ranks[i] == 1]
        top = leaders[0]
        if len(leaders) > 1:
            leader_names = [plain(alts[i]) for i in leaders[:3]]
            label = ", ".join(leader_names) + (f", and {len(leaders)-3} others" if len(leaders) > 3 else "")
            add("lead", "Shared lead", f"{label} share the highest utility ratio.")
            paragraphs.append(f"{names(leaders)} share the highest utility ratio. Their criterion profiles can differ.")
        other = next((i for i in order if ranks[i] != 1), None)
        if other is not None:
            deltas = [weighted[top][k] - weighted[other][k] for k in range(len(retained))]
            positive = [k for k, v in enumerate(deltas) if v > 0]
            negative = [k for k, v in enumerate(deltas) if v < 0]
            # A higher exact total guarantees at least one positive difference.
            peak = max(deltas)
            strongest = [k for k in positive if deltas[k] == peak]
            k = min(strongest, key=lambda k: criteria[retained[k]]["id"])
            c = criteria[retained[k]]
            prefix = "One leading alternative, " if len(leaders) > 1 else ""
            qualifier = "one of the largest weighted gains" if len(strongest) > 1 else "the largest weighted gain"
            add("advantage", "A weighted advantage",
                f"{prefix}{plain(alts[top])} has {qualifier} over {plain(alts[other])} on {plain(c)}.")
            paragraphs.append(f"Compared with {named(alts[other])}, {named(alts[top])} gains ground on {named(c)}. "
                              f"This is {qualifier} in their normalized, weighted contributions.")
            if negative:
                k = min(negative, key=lambda k: (deltas[k], criteria[retained[k]]["id"]))
                c = criteria[retained[k]]
                add("tradeoff", "A trade-off", f"{plain(alts[other])} has a larger weighted contribution on {plain(c)} than {plain(alts[top])}.")
                paragraphs.append(f"{named(alts[other])} has a larger weighted contribution on {named(c)}. "
                                  "The sum of the contributions determines the utility ratio.")
            else:
                paragraphs.append(f"{named(alts[top])} has no smaller weighted contribution on any retained criterion in this comparison.")
        missed = [j for j in retained if matrix[top][j] != ideal[j]]
        if missed:
            add("ideal", "Distance from the ideal",
                f"{plain(alts[top])} falls short of the observed ideal on {', '.join(plain(criteria[j]) for j in missed)}.")
            paragraphs.append(f"{named(alts[top])} does not match the observed ideal on {', '.join(named(criteria[j]) for j in missed)}.")
        else:
            add("ideal", "Matches the observed ideal", f"{plain(alts[top])} matches the observed ideal on every retained criterion.")
            paragraphs.append(f"{named(alts[top])} matches the observed ideal on the retained criteria.")
        paragraphs.append("The observed ideal combines the best recorded value on each retained criterion and need not be a feasible alternative. "
                          "The utility ratio measures utility relative to this reference within the current set; it is not a probability.")
        if len(cards) < 3 and len(active) > 1:
            largest = max(data["exactWeights"][j] for j in active)
            heaviest = [j for j in active if data["exactWeights"][j] == largest]
            if len(heaviest) == 1:
                c = criteria[heaviest[0]]
                add("weight", "Largest recorded weight", f"{plain(c)} has the largest weight among the varying criteria.")

    if active:
        ideal = [max(row[j] for row in matrix) if criteria[j]["direction"] == "max" else min(row[j] for row in matrix)
                 for j in range(len(criteria))]
        _, weighted, _, ideal_w, _, _ = normalized_contributions(
            matrix, data["exactWeights"], [c["direction"] for c in criteria], retained, ideal)
        charts.append({"key": "aras-weighted-contributions", "type": "bar", "title": "Weighted contributions to the ideal",
            "orientation": "horizontal", "stacked": True, "xAxis": {"label": "Weighted normalized utility", "min": 0},
            "yAxis": {"label": "Alternative"},
            "data": {"categories": [alts[i]["name"] for i in order] + ["Observed ideal"],
                     "categoryIds": [alts[i]["id"] for i in order] + ["__aras_observed_ideal__"],
                     "series": [{"key": criteria[j]["id"], "label": criteria[j]["name"],
                                 "values": [float(weighted[i][k]) for i in order] + [float(ideal_w[k])]}
                                for k, j in enumerate(retained)]}})
    if not u["scaleDefined"]:
        paragraphs.append("The flat input has no defined utility ratio. DSS records one as a convention for equality with the ideal.")
    elif not active and len(alts) > 1:
        paragraphs.append("The defined flat scale gives a utility ratio of one for every alternative.")
    contrast = expert_contrast(data)
    if contrast:
        paragraphs.append(contrast)
    facts = {**metadata, "available": True, "sourcePhase": data["sourcePhase"], "attemptId": data["attemptId"],
             "status": e["status"], "items": items, "criteria": criteria, "scaleDefined": u["scaleDefined"],
             "keyFindings": cards[:3]}
    facts["analysisCapabilities"] = []
    if (isinstance(data["attemptId"], str) and re.fullmatch(r"[a-fA-F0-9]{24}", data["attemptId"])
            and all(len(item["id"]) <= 128 for item in alts + criteria)
            and all(len(value) <= 512 for row in e["exactMatrix"] for value in row)
            and abs(sum(data["exactWeights"]) - 1) <= Fraction(1, 10**12)
            and 2 <= len(alts) <= 64 and 2 <= len(criteria) <= 32
            and len(alts) * len(criteria) * 102 <= 10000
            and any(sum(c["weight"] > 0 for c in criteria) - (c["weight"] > 0) > 0 for c in criteria)):
        facts["analysisCapabilities"] = ["criterionWeightSensitivityV1"]
        facts["weightSensitivity"] = {"version": 1, "transport": "arasWeightsV1", "metricName": "ARAS utility ratio",
            "metricLabel": "ARAS utility ratio", "preference": "higher", "recordedField": "score", "min": 0, "max": 1}
    sections = [{"id": "aras-contributions", "title": "Contributions to utility", "order": 0,
                 "description": "", "visualizations": charts}] if charts else []
    return {"facts": facts, "interpretation": "\n\n".join(paragraphs), "sections": sections, "visualizations": charts}
