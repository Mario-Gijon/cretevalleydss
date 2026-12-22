"""Explain only the verified, ID-keyed MARCOS execution."""
from fractions import Fraction
import re

from models.numeric_analysis_text import named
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


def _value(value):
    """Display an exact rational without rounding away a difference."""
    value = Fraction(value)
    return str(value.numerator) if value.denominator == 1 else f"{value.numerator}/{value.denominator}"


def _expert_evidence(data, retained):
    """Compare recorded ratings only for participating, compatible expert cells."""
    request = data["request"]
    evaluations = request.evaluations or []
    if len(evaluations) < 2:
        return None
    try:
        experts = [e["expert"] for e in evaluations]
        if (any(not isinstance(e.get("id"), str) or not e["id"].strip()
                or not isinstance(e.get("name"), str) or not e["name"].strip() for e in experts)
                or len({e["id"] for e in experts}) != len(experts)):
            return None
        for j in sorted(retained, key=lambda j: data["criteria"][j]["id"]):
            criterion = data["criteria"][j]
            source = next(c for c in request.context["criteria"] if c["id"] == criterion["id"])
            if source.get("evaluationMode") == "objective":
                continue
            for alternative in sorted(data["alternatives"], key=lambda a: a["id"]):
                ratings = [(expert, Fraction(str(e["payload"][alternative["id"]][criterion["id"]])))
                           for expert, e in zip(experts, evaluations)]
                ratings.sort(key=lambda pair: (pair[1], pair[0]["id"]))
                low, high = ratings[0], ratings[-1]
                if low[1] != high[1]:
                    return (f"On {named(criterion)}, {named(low[0])} recorded {_value(low[1])} for "
                            f"{named(alternative)} and {named(high[0])} recorded {_value(high[1])}. "
                            "This is a difference in the recorded ratings for that cell.")
    except (KeyError, TypeError, ValueError, ArithmeticError, StopIteration):
        return None
    return None


def analyze_issue(context):
    data = verified(context)
    if not data:
        return {"facts": {"available": False, "interpretationFormat": "marcos-report-v1", "keyFindings": []},
            "interpretation": "The saved execution does not provide verified MARCOS reference contributions. "
                              "Its recorded ranking remains available.",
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

    def difference(i, k, j):
        return (x[i][j] - x[k][j]) * (1 if criteria[j]["direction"] == "max" else -1)

    if e["status"] == "no-discrimination":
        paragraphs.append("All alternatives share the same exact MARCOS score. "
                          "The result identifies no preferred option.")
    elif e["status"] == "shared-lead":
        paragraphs.append(f"{', '.join(alt(i) for i in order if ranks[i] == 1)} share the leading score. "
                          "Their presentation order follows their identifiers.")
    else:
        top = order[0]
        paragraphs.append(f"{alt(top)} leads with utility {_value(e['exactScores'][top])}. "
                          f"The next rank has utility {_value(e['exactScores'][order[1]])}."
                          if len(order) > 1 else f"{alt(top)} has utility {_value(e['exactScores'][top])}.")

    for rank in sorted(set(ranks)):
        group = [i for i in order if ranks[i] == rank]
        if rank > 1 and len(group) > 1:
            paragraphs.append(f"{', '.join(alt(i) for i in group)} share rank {rank} with exact utility "
                              f"{_value(e['exactScores'][group[0]])}.")

    if not any(c["state"] == "active" for c in criteria):
        paragraphs.append("No positive-weight criterion distinguishes the alternatives. "
                          "The retained ideal and anti-ideal coincide.")
        if u["scaleDefined"]:
            paragraphs.append("The coincident references give utility 2/3 for every alternative.")
        else:
            paragraphs.append("Normalization is undefined on this flat input. "
                              "The DSS records 2/3 as a neutral convention without reference ratios.")
    else:
        top = order[0]
        # Stable criterion IDs make the examples independent of input column order.
        columns = sorted(retained, key=lambda j: criteria[j]["id"])
        ideal = {j: (max(row[j] for row in x) if criteria[j]["direction"] == "max"
                     else min(row[j] for row in x)) for j in columns}
        anti = {j: (min(row[j] for row in x) if criteria[j]["direction"] == "max"
                    else max(row[j] for row in x)) for j in columns}
        matched = [j for j in columns if x[top][j] == ideal[j]]
        missed = [j for j in columns if x[top][j] != ideal[j]]
        subject = f"One of the tied leaders, {alt(top)}," if ranks.count(1) > 1 else alt(top)
        plain_subject = (f"One of the tied leaders, {plain_alt(top)}," if ranks.count(1) > 1
                         else plain_alt(top))
        if missed:
            add("ideal", "An incomplete ideal match",
                f"{plain_subject} falls short of the observed ideal on {', '.join(plain_crit(j) for j in missed)}.")
            paragraphs.append(f"{subject} does not match the observed ideal on "
                              f"{', '.join(crit(j) for j in missed)}.")
            j = missed[0]
            paragraphs.append(f"On {crit(j)}, its recorded value is {_value(x[top][j])}, "
                              f"against the ideal value of {_value(ideal[j])}.")
        else:
            add("ideal", "An observed ideal match",
                f"{plain_subject} matches the best observed value on every retained criterion.")
            paragraphs.append(f"{subject} matches the best observed value on every retained criterion.")
        if matched and missed:
            paragraphs.append(f"{alt(top)} matches the ideal on {', '.join(crit(j) for j in matched)}.")

        # Prefer the nearest ranked alternative with a genuine two-sided tradeoff.
        other = next((i for i in order if i != top
                      and any(difference(top, i, j) > 0 for j in columns)
                      and any(difference(top, i, j) < 0 for j in columns)), None)
        if other is not None:
            better = next(j for j in columns if difference(top, other, j) > 0)
            worse = next(j for j in columns if difference(top, other, j) < 0)
            add("tradeoff", "A criterion trade-off",
                f"{plain_alt(top)} is stronger on {plain_crit(better)}, while "
                f"{plain_alt(other)} is stronger on {plain_crit(worse)}.")
            weighted = {j: k for k, j in enumerate(retained)}
            matrix = u["exactWeightedMatrix"]
            delta = lambda j: Fraction(matrix[top][weighted[j]]) - Fraction(matrix[other][weighted[j]])
            relation = ("Their exact utilities are equal." if ranks[top] == ranks[other]
                        else "The leading alternative has the higher total weighted utility.")
            paragraphs.append(f"Compared with {alt(other)}, {alt(top)} has a stronger recorded value on "
                              f"{crit(better)}, while {alt(other)} is stronger on {crit(worse)}. "
                              f"The weighted contributions differ by {_value(delta(better))} on {crit(better)} "
                              f"and {_value(delta(worse))} on {crit(worse)}, measured as "
                              f"{alt(top)} minus {alt(other)}. {relation}")

        b = Fraction(u["exactAntiIdealTotal"])
        a = Fraction(u["exactIdealTotal"])
        paragraphs.append(f"The observed ideal has weighted total {_value(a)} and the anti-ideal "
                          f"has weighted total {_value(b)}. Each reference combines the corresponding "
                          "best or worst observed value on each retained criterion.")
        if not b:
            add("reference", "Zero anti-ideal total",
                "The anti-ideal total is zero, so the scores use the continuous extension.")
            paragraphs.append("The anti-ideal ratio and the original utility functions are undefined. "
                              "The continuous extension gives each alternative its weighted total divided by "
                              "the ideal total.")
        else:
            matches = [i for i in order if all(x[i][j] == anti[j] for j in columns)]
            # With one criterion, or two alternatives on two criteria, the
            # reference card would repeat the ideal match or trade-off.
            if matches and len(columns) > 1 and (len(alts) > 2 or len(columns) > 2):
                add("reference", "An observed anti-ideal match",
                    f"{', '.join(plain_alt(i) for i in matches)} "
                    f"{'matches' if len(matches) == 1 else 'match'} the anti-ideal on every retained criterion.")
            elif not matches and len(columns) > 1 and (len(alts) > 2 or len(columns) > 2):
                add("reference", "An unattained anti-ideal",
                    "No alternative combines the least favorable observed values on every retained criterion.")
            paragraphs.append("The two utility ratios use the same alternative total and the fixed reference "
                              "totals. They describe the same score from two reference points.")
        if len(retained) < len(criteria):
            paragraphs.append("Constant and zero-weight criteria are excluded from the calculation. "
                              "The remaining weights keep their recorded values.")
        paragraphs.append("These comparisons use the recorded weights and do not establish how the order "
                          "would change under different weights.")
        if u["scaleDefined"]:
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

    contrast = _expert_evidence(data, retained)
    if contrast:
        paragraphs.append(contrast)
    facts = {"available": True, "sourcePhase": data["sourcePhase"], "attemptId": data["attemptId"],
        "status": e["status"], "items": items, "criteria": criteria, "scaleDefined": u["scaleDefined"],
        "interpretationFormat": "marcos-report-v1", "keyFindings": cards}
    facts["analysisCapabilities"] = []
    if (isinstance(data["attemptId"], str) and re.fullmatch(r"[a-fA-F0-9]{24}", data["attemptId"])
            and all(len(item["id"]) <= 128 for item in alts + criteria)
            and all(len(value) <= 2048 for row in e["exactMatrix"] for value in row)
            and abs(sum(Fraction(str(c["weight"])) for c in criteria) - 1) <= Fraction(15, 10000)
            and 2 <= len(alts) <= 64 and 2 <= len(criteria) <= 32
            and len(alts) * len(criteria) * 102 <= 10000):
        facts["analysisCapabilities"] = ["criterionWeightSensitivityV1"]
        facts["weightSensitivity"] = {"version": 1, "transport": "marcosWeightsV1",
            "metricName": "MARCOS utility", "metricLabel": "MARCOS utility", "preference": "higher",
            "recordedField": "score", "min": 0, "max": 1}
    sections = [{"id": "marcos-contributions", "title": "Contributions to the references", "order": 0,
        "description": "", "visualizations": charts}] if charts else []
    return {"facts": facts, "interpretation": "\n\n".join(paragraphs), "sections": sections, "visualizations": charts}
