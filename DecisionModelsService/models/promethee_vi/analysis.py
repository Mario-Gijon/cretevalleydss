"""Read only the verified DSS reference flow, with explicitly limited path evidence."""
from models.numeric_analysis_text import named
from models.shared_numeric_analysis import expert_contrast
from schemas.model_requests import GenericModelExecutionRequest
from .input import promethee_input
from .numeric_contract import VARIANT, TIE_TOLERANCE
from .run import calculate_evidence


def verified(context):
    rounds = [r for r in context.get("rounds", []) if isinstance(r, dict) and type(r.get("phase")) is int]
    if not rounds:
        return None
    r = max(rounds, key=lambda x: x["phase"])
    execution = r.get("execution") or {}
    result = execution.get("result") or {}
    raw = result.get("rawOutput") or {}
    e = raw.get("prometheeViRanking") or {}
    if e.get("version") != 1 or e.get("variant") != VARIANT:
        return None
    try:
        request = GenericModelExecutionRequest.model_validate(execution["input"])
        source = promethee_input(request)
        expected = calculate_evidence(source, include_plots=False)
        if any(raw.get(k) != v for k, v in expected.items()):
            return None
        e = expected["prometheeViRanking"]
        rows = (result.get("standardResult") or {}).get("rankedAlternatives")
        ids, names = source["alternative_ids"], source["alternative_names"]
        if not isinstance(rows, list) or len(rows) != len(ids):
            return None
        for row, i in zip(rows, e["order"]):
            if (row.get("alternativeId") != ids[i] or row.get("name") != names[i]
                    or row.get("rank") != e["ranks"][i] or row.get("score") != e["scores"][i]):
                return None
        return {"sourcePhase": r["phase"], "attemptId": execution.get("attemptId"), "raw": expected,
                "request": request, "alternatives": [{"id": a, "name": n} for a, n in zip(ids, names)],
                "criteria": [{"id": c["id"], "name": c["name"]} for c in request.context["criteria"]]}
    except (ValueError, KeyError, TypeError, ArithmeticError):
        return None


def analyze_issue(context):
    data = verified(context)
    if not data:
        cards = [
            {"kind": "evidence", "title": "Saved evidence is limited", "text": "The stored result does not verify the reference flows."},
            {"kind": "scope", "title": "Recorded order", "text": "The saved ranking remains available as recorded."},
            {"kind": "limits", "title": "Sensitivity unavailable", "text": "The saved result cannot establish changes along the weight path."}]
        return {"facts": {"available": False, "interpretationFormat": "promethee_vi-report-v1", "keyFindings": cards},
                "interpretation": "The saved execution does not provide verified reference flows. Its recorded ranking remains available.",
                "sections": [], "visualizations": []}
    raw, alts, criteria = data["raw"], data["alternatives"], data["criteria"]
    e, f = raw["prometheeViRanking"], raw["prometheeViFlows"]
    order, scores, ranks = e["order"], e["scores"], e["ranks"]
    flows, weights, path = f["criterionFlows"], e["referenceWeights"], f["pathSamples"]
    cards, paragraphs = [], []

    def card(kind, title, text):
        cards.append({"kind": kind, "title": title, "text": text})

    def an(i):
        return named(alts[i])

    def cn(j):
        return named(criteria[j])

    def plain(items, i):
        return items[i]["name"]

    def leaders(sample):
        return {alts[i]["id"] for i, rank in enumerate(sample["ranks"] or []) if rank == 1}

    # Find an actual opposing contribution between the first reference group
    # and another alternative. A tied reference group is described as such.
    top = order[0]
    pair = next(((i, j, k) for i in order for j in order if i < j
                 for k in range(len(criteria)) for _ in [0]
                 if weights[k] > 0 and flows[i][k] != flows[j][k]), None)
    if pair:
        i, j, k = pair
        sign = flows[i][k] - flows[j][k]
        better, worse = (i, j) if sign > 0 else (j, i)
        card("criterion", "A criterion contrast",
             f"{plain(alts, better)} has a stronger net preference on {plain(criteria, k)} than {plain(alts, worse)}.")
        paragraphs.append(f"On {cn(k)}, {an(better)} has a stronger net preference than {an(worse)}. "
            "This reflects how each option compares with the other alternatives on that criterion.")
    else:
        card("criterion", "Shared criterion flows", "The weighted criteria do not distinguish the alternatives by their net preference flows.")
        paragraphs.append("The criteria with positive reference weight do not distinguish the alternatives by their net preference flows.")

    # Identify an actual offset between criteria for the reference leader.
    other = next((i for i in order if i != top and
        any(weights[j]*(flows[top][j]-flows[i][j]) > TIE_TOLERANCE for j in range(len(criteria))) and
        any(weights[j]*(flows[top][j]-flows[i][j]) < -TIE_TOLERANCE for j in range(len(criteria)))), None)
    if other is not None:
        plus = max(range(len(criteria)), key=lambda j: weights[j]*(flows[top][j]-flows[other][j]))
        minus = min(range(len(criteria)), key=lambda j: weights[j]*(flows[top][j]-flows[other][j]))
        card("tradeoff", "An offset between criteria",
             f"{plain(criteria, plus)} favors {plain(alts, top)} over {plain(alts, other)}, while {plain(criteria, minus)} favors the other option.")
        paragraphs.append(f"Compared with {an(other)}, {an(top)} gains on {cn(plus)} and gives ground on {cn(minus)}. "
            "The reference flow combines these opposing contributions using the configured diagonal weights.")
    else:
        j = max(range(len(criteria)), key=lambda j: max(abs(weights[j]*flows[i][j]) for i in order))
        card("tradeoff", "Reference contribution",
             f"{plain(criteria, j)} contributes to the reference flow." if any(weights[j]*flows[i][j] for i in order)
             else "The recorded criteria provide no nonzero reference contribution.")
        paragraphs.append(f"The contribution from {cn(j)} is included in the reference flow."
            if any(weights[j]*flows[i][j] for i in order) else
            "The recorded criteria yield no nonzero reference contributions.")

    valid = [s for s in path if s["ranks"] is not None]
    fixed = e["parameters"]["lower"] == e["parameters"]["upper"]
    changed = next(((a, b) for a, b in zip(valid, valid[1:]) if leaders(a) != leaders(b)), None)
    if fixed:
        card("sensitivity", "Fixed weights", "The bounds fix every weight. No alternative weight combination is admissible.")
        paragraphs.append("The lower and upper bounds coincide for every criterion. The configuration has one admissible weight vector, so there is no weight range to explore.")
    elif path[0]["ranks"] is not None and leaders(path[0]) != leaders(path[-1]):
        def names(sample):
            return ", ".join(plain(alts, i) for i, r in enumerate(sample["ranks"]) if r == 1)
        low, high = names(path[0]), names(path[-1])
        card("sensitivity", "Different leaders at the bounds", f"{low} leads at the lower bounds; {high} leads at the upper bounds.")
        paragraphs.append(f"{low} leads at the lower bounds, while {high} leads at the upper bounds. These profiles move all weights together. Other admissible combinations lie outside this comparison.")
    elif changed:
        a, b = changed
        names_a = ", ".join(plain(alts, i) for i, r in enumerate(a["ranks"]) if r == 1)
        names_b = ", ".join(plain(alts, i) for i, r in enumerate(b["ranks"]) if r == 1)
        card("sensitivity", "A change along the path", f"The sampled lead changes from {names_a} at t = {a['t']:g} to {names_b} at t = {b['t']:g}.")
        paragraphs.append(f"Along the sampled weight path, {names_a} leads at t = {a['t']:g} and {names_b} leads at t = {b['t']:g}. The samples show a change between those positions. Other admissible weight combinations were not tested by this chart.")
    else:
        card("sensitivity", "Sampled path only", "The sampled positions share the same leading group. Other weight combinations remain untested.")
        paragraphs.append("The leading group is unchanged at the valid sampled positions on the configured path. The path covers only a subset of the admissible weight box, so this does not establish a lead throughout it.")
    paragraphs.append("The reference result averages flows at the configured midpoint positions. The path samples use the same common position for every criterion. They do not represent probabilities.")
    contrast = expert_contrast(data)
    if contrast:
        paragraphs.append(contrast)
    # A criterion flow is signed. A diverging heatmap keeps negative contributions visible.
    charts = [{"key": "promethee-vi-criterion-flows", "type": "heatmap", "title": "Net preference by criterion",
               "scale": {"kind": "diverging", "min": -1, "max": 1, "center": 0, "valuePrecision": 4},
               "data": {"rows": [{"key": alts[i]["id"], "label": alts[i]["name"]} for i in order],
                        "columns": [{"key": c["id"], "label": c["name"]} for c in criteria],
                        "values": [[weights[j]*flows[i][j] for j in range(len(criteria))] for i in order]}}]
    if f["referencePreferences"] is not None:
        charts.append({"key": "promethee-vi-pairwise", "type": "heatmap", "title": "Reference pairwise preferences",
               "scale": {"kind": "sequential", "min": 0, "max": 1, "valuePrecision": 4},
               "data": {"rows": [{"key": a["id"], "label": a["name"]} for a in alts],
                        "columns": [{"key": a["id"], "label": a["name"]} for a in alts],
                        "values": f["referencePreferences"]}})

    facts = {"available": True, "sourcePhase": data["sourcePhase"], "attemptId": data["attemptId"],
             "status": e["status"], "items": [{**alts[i], "rank": ranks[i], "score": scores[i]} for i in order],
             "criteria": criteria, "interpretationFormat": "promethee_vi-report-v1", "keyFindings": cards}
    return {"facts": facts, "interpretation": "\n\n".join(paragraphs), "visualizations": charts,
            "sections": [{"id": "promethee-vi-flows", "title": "Preference flows", "order": 0,
                          "description": "", "visualizations": charts}]}
