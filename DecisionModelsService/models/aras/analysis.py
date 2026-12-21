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
    execution = r.get("execution") or {}
    result = execution.get("result") or {}
    raw = result.get("rawOutput") or {}
    if (raw.get("arasRanking") or {}).get("version") != 1:
        return None
    try:
        request = GenericModelExecutionRequest.model_validate(execution["input"])
        source = aras_input(request)
        expected = calculate_evidence(collective_exact(source["matrices"]), source["weights"],
            source["criterion_directions"], source["alternative_ids"], source["criterion_ids"])
        if any(raw.get(k) != v for k, v in expected.items()):
            return None
        rows = (result.get("standardResult") or {}).get("rankedAlternatives")
        e = expected["arasRanking"]
        if not isinstance(rows, list) or len(rows) != len(source["alternative_ids"]):
            return None
        for row, i in zip(rows, expected["collective_ranking"]):
            if (row.get("alternativeId") != source["alternative_ids"][i]
                    or row.get("name") != source["alternative_names"][i]
                    or row.get("rank") != e["ranks"][i] or row.get("score") != expected["collective_scores"][i]):
                return None
        criteria = (request.context or {})["criteria"]
        return {"sourcePhase": r["phase"], "attemptId": execution.get("attemptId"), "raw": expected,
                "request": request,
                "alternatives": [{"id": a, "name": n} for a, n in zip(source["alternative_ids"], source["alternative_names"])],
                "criteria": [{"id": c["id"], "name": c["name"], "direction": d, "weight": float(w)}
                             for c, d, w in zip(criteria, source["criterion_directions"], source["weights"])]}
    except (ValueError, KeyError, TypeError, ArithmeticError):
        return None


def analyze_issue(context):
    data = verified(context)
    if not data:
        cards = [
            {"kind": "evidence", "title": "Saved evidence is limited", "text": "The stored result does not verify the ideal comparison."},
            {"kind": "scope", "title": "Recorded order", "text": "The saved ranking remains available as recorded."},
            {"kind": "limits", "title": "Criterion contributions", "text": "Weighted contributions cannot be established from this evidence."},
        ]
        return {"facts": {"available": False, "interpretationFormat": "aras-report-v1", "keyFindings": cards},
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
        plain = re.sub(r"\\(.)", r"\1", text.replace("**", ""))
        cards.append({"kind": kind, "title": title, "text": plain})
    active = [j for j, c in enumerate(criteria) if c["state"] == "active"]
    if not active:
        add("variation", "No weighted difference", "No positive-weight criterion distinguishes the alternatives.")
        add("reference", "Shared reference", "All alternatives match the observed ideal on the retained criteria.")
        add("scale", "Utility scale", "The ratio is one for a defined flat scale." if u["scaleDefined"]
            else "The DSS records equality with the ideal as one when the flat scale is undefined.")
        paragraphs.append("The weighted criteria do not distinguish these alternatives. All share the same position, and no preferred option can be identified.")
        if not u["scaleDefined"]:
            paragraphs.append("The original scale is undefined for the flat input. The DSS uses one to denote equality with the ideal as a convention. It does not represent a calculated ratio or a recommendation.")
    else:
        leaders = [i for i in order if ranks[i] == 1]
        top = leaders[0]
        names = lambda indices: ", ".join(named(alts[i]) for i in indices)
        exact_weighted = []
        ideal = [max(row[j] for row in matrix) if criteria[j]["direction"] == "max" else min(row[j] for row in matrix) for j in retained]
        weights = [Fraction(str(c["weight"])) for c in criteria]
        _, exact_weighted, _, ideal_w, _, _ = normalized_contributions(
            matrix, weights, [c["direction"] for c in criteria], retained, ideal)
        strongest = [k for k, v in enumerate(exact_weighted[top]) if v == max(exact_weighted[top])]
        k = min(strongest, key=lambda k: criteria[retained[k]]["id"])
        c = criteria[retained[k]]
        add("contribution", "A large contribution", f"{named(alts[top])} receives {'one of its largest' if len(strongest)>1 else 'its largest'} weighted contribution{'s' if len(strongest)>1 else ''} from {named(c)}.")
        matched = [j for j, v in zip(retained, ideal) if matrix[top][j] == v]
        missed = [j for j in retained if j not in matched]
        if missed:
            add("ideal", "Distance from the ideal", f"{named(alts[top])} falls short of the observed ideal on {', '.join(named(criteria[j]) for j in missed)}.")
        else:
            add("ideal", "Ideal on active criteria", f"{named(alts[top])} matches the observed ideal on every retained criterion.")
        other = next((i for i in order if ranks[i] != 1), None)
        if other is not None:
            advantages = [j for j in retained if (matrix[top][j] - matrix[other][j]) * (1 if criteria[j]["direction"] == "max" else -1) > 0]
            tradeoffs = [j for j in retained if (matrix[top][j] - matrix[other][j]) * (1 if criteria[j]["direction"] == "max" else -1) < 0]
            j = min(advantages, key=lambda j: criteria[j]["id"])
            if tradeoffs:
                q = min(tradeoffs, key=lambda j: criteria[j]["id"])
                add("tradeoff", "A trade-off", f"{named(alts[top])} has an advantage over {named(alts[other])} on {named(criteria[j])}, while {named(alts[other])} is stronger on {named(criteria[q])}.")
                paragraphs.append(f"{named(alts[top])} gains ground on {named(criteria[j])} compared with {named(alts[other])}, while giving up ground on {named(criteria[q])}. The weighted contributions combine these differences into the utility ratio.")
            else:
                add("advantage", "A criterion advantage", f"{named(alts[top])} performs better than {named(alts[other])} on {named(criteria[j])}.")
                paragraphs.append(f"Compared with {named(alts[other])}, {named(alts[top])} performs better on {named(criteria[j])} and is no worse on the other retained criteria.")
        else:
            add("balance", "Equal utility", "The weighted contributions add up to the same utility for every alternative.")
            paragraphs.append("The retained criteria vary, but their weighted contributions sum to the same utility for every alternative. The result does not identify a preferred option.")
        if len(leaders) > 1 and len(leaders) < len(alts):
            paragraphs.append(f"{names(leaders)} share the leading utility ratio. Their criterion profiles can still differ.")
        wmax = max(Fraction(str(criteria[j]["weight"])) for j in retained)
        strongest_weights = [j for j in retained if Fraction(str(criteria[j]["weight"])) == wmax]
        paragraphs.append(f"{', '.join(named(criteria[j]) for j in strongest_weights)} {'has' if len(strongest_weights)==1 else 'share'} the largest recorded weight among the criteria that distinguish the alternatives. Weight and normalized performance both affect each contribution.")
        if missed:
            paragraphs.append(f"The observed ideal combines the best value on each retained criterion. {named(alts[top])} does not match that combination on {', '.join(named(criteria[j]) for j in missed)}. The ratio measures utility relative to this reference within the current set.")
        else:
            paragraphs.append(f"{named(alts[top])} matches the observed ideal on the retained criteria. The reference combines observed best values and need not be a feasible alternative.")
        charts.append({"key": "aras-weighted-contributions", "type": "bar", "title": "Weighted contributions to the ideal",
            "orientation": "horizontal", "stacked": True, "xAxis": {"label": "Weighted normalized utility", "min": 0},
            "yAxis": {"label": "Alternative"},
            "data": {"categories": [alts[i]["name"] for i in order] + ["Observed ideal"],
                     "categoryIds": [alts[i]["id"] for i in order] + ["__aras_observed_ideal__"],
                     "series": [{"key": criteria[j]["id"], "label": criteria[j]["name"],
                                 "values": [float(exact_weighted[i][k]) for i in order] + [float(ideal_w[k])]}
                                for k, j in enumerate(retained)]}})
    if active and e["status"] == "no-discrimination":
        cards.clear()
        paragraphs.clear()
        add("balance", "Equal utility", "Different criterion profiles produce the same weighted utility.")
        largest = max(Fraction(str(criteria[j]["weight"])) for j in active)
        important = [j for j in active if Fraction(str(criteria[j]["weight"])) == largest]
        add("weight", "Largest recorded weight", f"{', '.join(named(criteria[j]) for j in important)} "
            f"{'has' if len(important) == 1 else 'share'} the largest weight among the varying criteria.")
        j = min(active, key=lambda j: criteria[j]["id"])
        low = min(range(len(alts)), key=lambda i: (matrix[i][j], alts[i]["id"]))
        high = min(range(len(alts)), key=lambda i: (-matrix[i][j], alts[i]["id"]))
        add("variation", "Different evaluations", f"{named(alts[low])} and {named(alts[high])} have different evaluations on {named(criteria[j])}.")
        paragraphs.append("The criterion profiles differ, but their weighted contributions add up to the same utility. No preferred option follows from this result.")
        paragraphs.append(f"On {named(criteria[j])}, {named(alts[low])} and {named(alts[high])} have different recorded collective values. "
                          "The observed ideal combines the best value on each retained criterion, so it need not be a feasible alternative.")
    contrast = expert_contrast(data)
    if contrast:
        paragraphs.append(contrast)
    facts = {"available": True, "sourcePhase": data["sourcePhase"], "attemptId": data["attemptId"],
             "status": e["status"], "items": items, "criteria": criteria, "scaleDefined": u["scaleDefined"],
             "interpretationFormat": "aras-report-v1", "keyFindings": cards}
    sections = [{"id": "aras-contributions", "title": "Contributions to utility", "order": 0,
                 "description": "", "visualizations": charts}] if charts else []
    return {"facts": facts, "interpretation": "\n\n".join(paragraphs), "sections": sections, "visualizations": charts}
