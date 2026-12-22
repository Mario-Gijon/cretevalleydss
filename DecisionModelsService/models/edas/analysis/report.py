"""Explain only the verified, versioned EDAS execution."""
from fractions import Fraction
import re
from models.numeric_analysis_text import named
from models.shared_numeric_analysis import expert_contrast
from ..input import edas_input
from ..run import calculate_evidence, collective_exact
from schemas.model_requests import GenericModelExecutionRequest
from services.results_analysis.visualization_contract import descriptor


def verified(context):
    rounds = [r for r in context.get("rounds", []) if isinstance(r, dict) and type(r.get("phase")) is int]
    if not rounds:
        return None
    r = max(rounds, key=lambda x: x["phase"])
    execution = r.get("execution") or {}
    if not isinstance(execution, dict):
        return None
    result = execution.get("result") or {}
    if not isinstance(result, dict):
        return None
    raw = result.get("rawOutput") or {}
    if not isinstance(raw, dict) or not isinstance(raw.get("edasRanking"), dict) or raw["edasRanking"].get("version") != 1:
        return None
    try:
        request = GenericModelExecutionRequest.model_validate(execution["input"])
        source = edas_input(request)
        expected = calculate_evidence(collective_exact(source["matrices"]), source["weights"],
            source["criterion_directions"], source["alternative_ids"], source["criterion_ids"])
        if any(raw.get(k) != v for k, v in expected.items()):
            return None
        standard = result.get("standardResult") or {}
        if not isinstance(standard, dict):
            return None
        rows = standard.get("rankedAlternatives")
        e = expected["edasRanking"]
        if not isinstance(rows, list) or len(rows) != len(source["alternative_ids"]):
            return None
        for row, i in zip(rows, expected["collective_ranking"]):
            if (not isinstance(row, dict) or row.get("alternativeId") != source["alternative_ids"][i]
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
        return {"facts": {"available": False, "interpretationFormat": "edas-report-v1", "keyFindings": [],
                          "keyFindingsVersion": 1, "analysisCapabilities": [],
                          "interpretationPresentation": "verifiedMarkdownV1", "interpretationScope": "stage"},
                "interpretation": "The saved execution does not provide verified distances from the average. Its recorded ranking remains available.",
                "sections": [], "visualizations": []}
    raw, alts, criteria = data["raw"], data["alternatives"], data["criteria"]
    e, d = raw["edasRanking"], raw["edasDistances"]
    order, ranks = raw["collective_ranking"], e["ranks"]
    sp, sn = [Fraction(x) for x in d["exactSp"]], [Fraction(x) for x in d["exactSn"]]
    matrix = [[Fraction(x) for x in row] for row in e["exactMatrix"]]
    means = [sum(row[j] for row in matrix) / len(matrix) for j in range(len(criteria))]
    def side(i, j):
        delta = (matrix[i][j] - means[j]) * (1 if criteria[j]["direction"] == "max" else -1)
        return "favorable" if delta > 0 else "unfavorable" if delta < 0 else "zero"
    states = d["criterionStates"]
    active = [j for j, state in enumerate(states) if state == "active"]
    items = [{**alts[i], "rank": ranks[i], "score": raw["collective_scores"][i],
              "sp": d["sp"][i], "sn": d["sn"][i],
              "nsp": d["nsp"][i] if d["nsp"] is not None else None,
              "nsn": d["nsn"][i] if d["nsn"] is not None else None}
             for i in order]
    criteria = [{**c, "average": d["averages"][j], "state": states[j]} for j, c in enumerate(criteria)]
    cards, paragraphs, charts = [], [], []
    def add(kind, title, text):
        cards.append({"kind": kind, "title": title, "text": text})
    def names(indices, markdown=False):
        labels = [named(alts[i]) if markdown else alts[i]["name"] for i in indices[:3]]
        if len(indices) > 3:
            return ", ".join(labels) + f", and {len(indices) - 3} others"
        return " and ".join(labels) if len(labels) == 2 else ", ".join(labels)
    if not active:
        add("variation", "No weighted difference", "No informative criterion has a positive weight, so every alternative receives the neutral score of 0.5.")
        paragraphs.append("The weighted criteria do not distinguish the alternatives. The shared neutral score is a DSS convention for this case. The normalized distance terms are undefined, so the result does not identify a preferred option.")
    else:
        leaders = [i for i in order if ranks[i] == 1]
        if len(leaders) == len(alts):
            add("balance", "Equal appraisal", "The weighted favorable and unfavorable distances balance to the same appraisal for every alternative.")
            paragraphs.append("The alternatives have the same appraisal score. The score does not distinguish a preferred option.")
            if len(set(sp)) > 1:
                group = [i for i in order if sp[i] == max(sp)]
                add("favorable", "Favorable distances", f"{names(group)} {'has' if len(group) == 1 else 'have'} the largest weighted favorable distance.")
            if len(set(sn)) > 1:
                group = [i for i in order if sn[i] == min(sn)]
                add("unfavorable", "Unfavorable distances", f"{names(group)} {'has' if len(group) == 1 else 'have'} the smallest weighted unfavorable distance.")
        else:
            best_p = max(sp)
            favorable = [i for i in order if sp[i] == best_p]
            best_n = min(sn)
            protected = [i for i in order if sn[i] == best_n]
            if favorable == protected:
                add("balance", "Favorable and unfavorable distances",
                    f"{names(favorable)} {'has' if len(favorable) == 1 else 'have'} both the largest weighted favorable distance and the smallest weighted unfavorable distance.")
            else:
                add("balance", "Favorable distances", f"{names(favorable)} {'has' if len(favorable) == 1 else 'have'} the largest weighted distance on the favorable side of the average.")
                add("protection", "Unfavorable distances", f"{names(protected)} {'has' if len(protected) == 1 else 'have'} the smallest weighted distance on the unfavorable side.")
            a = leaders[0]
            other = next((i for i in order if sp[i] > sp[a] and sn[i] > sn[a]), None)
            if other is not None:
                add("tradeoff", "A trade-off", f"{alts[other]['name']} has more favorable distance than {alts[a]['name']}, along with more unfavorable distance.")
            else:
                # The weighted relative distances are dimensionless contributions
                # to the same totals. Never compare raw criterion measurements.
                i = a if any(matrix[a][j] != means[j] for j in active) else next(
                    i for i in order if any(matrix[i][j] != means[j] for j in active))
                contributions = {j: abs(matrix[i][j] - means[j]) / means[j] * Fraction(str(criteria[j]["weight"])) for j in active}
                peak = max(contributions.values())
                strongest = [j for j in active if contributions[j] == peak]
                j = min(strongest, key=lambda j: criteria[j]["id"])
                position = "above" if matrix[i][j] > means[j] else "below"
                qualifier = "one of its largest weighted distances" if len(strongest) > 1 else "its largest weighted distance"
                add("criterion", "A weighted difference",
                    f"{alts[i]['name']} is {position} the group average on {criteria[j]['name']}. This is {qualifier}, on the {side(i, j)} side.")
            if len(leaders) < len(alts):
                if len(leaders) > 1:
                    paragraphs.append(f"{names(leaders, markdown=True)} share the highest appraisal. The following comparison uses {named(alts[a])} as one of those leaders.")
                b = next(i for i in order if ranks[i] != 1)
                if sp[a] > sp[b] and sn[a] > sn[b]:
                    paragraphs.append(f"{named(alts[a])} has more favorable distance than {named(alts[b])}, but also more unfavorable distance. The appraisal combines both sides after scaling each against the largest observed total.")
                else:
                    paragraphs.append(f"Compared with {named(alts[b])}, {named(alts[a])} has "
                        f"{'more' if sp[a] > sp[b] else 'less' if sp[a] < sp[b] else 'the same'} "
                        f"favorable distance and {'more' if sn[a] > sn[b] else 'less' if sn[a] < sn[b] else 'the same'} "
                        "unfavorable distance. Both totals are weighted by the recorded criteria.")
            else:
                paragraphs.append("Several alternatives share the leading appraisal. Their individual distances can still differ.")
            varied = [j for j in active if matrix[a][j] != means[j]]
            if varied:
                contribution = lambda j: abs(matrix[a][j] - means[j]) / means[j] * Fraction(str(criteria[j]["weight"]))
                peak = max(contribution(j) for j in varied)
                strongest = [j for j in varied if contribution(j) == peak]
                j = min(strongest, key=lambda j: criteria[j]["id"])
                qualifier = "one of the largest weighted contributions" if len(strongest) > 1 else "the largest weighted contribution"
                paragraphs.append(f"For {named(alts[a])}, {named(criteria[j])} provides {qualifier} "
                    f"to its {side(a, j)} distance from the average.")
            if len(active) > 1:
                j = max(active, key=lambda j: (Fraction(str(criteria[j]["weight"])), criteria[j]["id"]))
                paragraphs.append(f"The recorded weight for {named(criteria[j])} is {criteria[j]['weight']:.6g}, the largest among the criteria that distinguish these alternatives.")
        paragraphs.append("The distances describe performance relative to this group’s average on each criterion. Higher appraisal scores are preferred within this decision. The recorded criterion weights are applied before the favorable and unfavorable totals are scaled separately.")
        if (len(data["request"].evaluations or []) > 1
                and any(c.get("evaluationMode", "expert") == "expert" for c in data["request"].context["criteria"])):
            paragraphs.append("For expert-rated criteria, the collective values are the arithmetic means of the recorded evaluations.")
    if active:
        values = [[(d["pda"][i][j] - d["nda"][i][j]) if j in active else None
                   for j in range(len(criteria))] for i in order]
        charts.append({"key": "edas-average-distances", "type": "heatmap", "title": "Distance from the average",
            "description": "Each cell shows the direction-aware distance from the criterion average.",
            "scale": {"kind": "diverging", "center": 0, "valuePrecision": 4},
            "data": {"rows": [{"key": alts[i]["id"], "label": alts[i]["name"]} for i in order],
                     "columns": [{"key": c["id"], "label": c["name"]} for c in criteria], "values": values,
                     "details": [[{"note": "No weighted distance on this criterion."} if j not in active else
                                  {"configuredWeight": criteria[j]["weight"], "direction": criteria[j]["direction"]}
                                  for j in range(len(criteria))] for _ in order]}})
        charts.append({"key": "edas-weighted-distances", "type": "bar", "title": "Weighted distances",
            "description": "Bars show the favorable and unfavorable weighted totals.",
            "orientation": "horizontal", "xAxis": {"label": "Weighted distance"}, "yAxis": {"label": "Alternative"},
            "valueAxis": {"min": 0}, "data": {"categories": [alts[i]["name"] for i in order],
                "categoryIds": [alts[i]["id"] for i in order], "series": [
                    {"key": "sp", "label": "Favorable", "values": [d["sp"][i] for i in order]},
                    {"key": "sn", "label": "Unfavorable", "values": [d["sn"][i] for i in order]}]}})
    contrast = expert_contrast(data)
    if contrast:
        paragraphs.append(contrast)
    charts = [descriptor(key=chart["key"], stage="alternativeEvaluation", type=chart["type"], title=chart["title"],
        description=("Compare each row with the criterion average. Positive distances are favorable, including lower costs; negative distances are unfavorable."
                     if chart["type"] == "heatmap" else
                     "Compare the weighted favorable and unfavorable distances for each alternative. Larger favorable totals and smaller unfavorable totals are preferred."),
        data=chart["data"], scale=chart.get("scale", {"kind": "score", "min": 0}),
        info={"details": ("Distances are relative to each criterion’s average. Zero is at the average. A dash marks a criterion with no weighted distance."
                          if chart["type"] == "heatmap" else
                          "EDAS scales each side by its largest total before combining them in the appraisal. These weighted totals have no fixed upper bound of one.")},
        **{k: v for k, v in chart.items() if k not in {"key", "type", "title", "description", "data", "scale"}})
        for chart in charts]
    facts = {"available": True, "sourcePhase": data["sourcePhase"], "attemptId": data["attemptId"],
             "status": e["status"], "items": items, "criteria": criteria, "normalizationDefined": d["nsp"] is not None,
             "interpretationFormat": "edas-report-v1", "interpretationPresentation": "verifiedMarkdownV1",
             "interpretationScope": "execution", "keyFindingsVersion": 1, "keyFindings": cards[:3],
             "analysisCapabilities": []}
    if (isinstance(data["attemptId"], str) and re.fullmatch(r"[a-fA-F0-9]{24}", data["attemptId"])
            and all(len(item["id"]) <= 128 for item in alts + criteria)
            and all(len(value) <= 512 for row in e["exactMatrix"] for value in row)
            and abs(sum(Fraction(str(c["weight"])) for c in criteria) - 1) <= Fraction(1, 10**12)
            and 2 <= len(alts) <= 64
            and 2 <= len(criteria) <= 32 and len(alts) * len(criteria) * 102 <= 10000
            and any(sum(c["weight"] > 0 for c in criteria) - (c["weight"] > 0) > 0 for c in criteria)):
        facts["analysisCapabilities"] = ["criterionWeightSensitivityV1"]
        facts["weightSensitivity"] = {"version": 1, "transport": "edasWeightsV1", "metricName": "EDAS appraisal",
            "metricLabel": "EDAS appraisal", "preference": "higher", "recordedField": "score", "min": 0, "max": 1}
    sections = [{"id": "edas-distances", "title": "Distances from the average", "order": 0,
                 "description": "Compare the distances used by EDAS.", "visualizations": charts}] if charts else []
    return {"facts": facts, "interpretation": "\n\n".join(paragraphs), "sections": sections, "visualizations": charts}
