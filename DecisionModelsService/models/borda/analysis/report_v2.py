"""Narrative and chart evidence for the corrected Borda contract."""
import numpy as np

from .report import escaped, named, plain


def names(items, render=plain):
    values = [render(x) for x in items]
    return " and ".join(values) if len(values) == 2 else ", ".join(values)


def expert_contrast(context, facts):
    rounds = [r for r in context.get("rounds", []) if isinstance(r, dict) and type(r.get("phase")) is int]
    if not rounds:
        return None
    execution = max(rounds, key=lambda r: r["phase"]).get("execution") or {}
    request = execution.get("input") or {}
    evaluations = request.get("evaluations")
    alternatives = (request.get("context") or {}).get("alternatives")
    criteria = (request.get("context") or {}).get("criteria")
    matrix = ((execution.get("result") or {}).get("rawOutput") or {}).get("collective_matrix")
    if not isinstance(evaluations, list) or len(evaluations) < 2 or not isinstance(matrix, list):
        return None
    try:
        submitted = []
        for evaluation in evaluations:
            expert = evaluation["expert"]
            if not isinstance(expert.get("name"), str) or not expert["name"].strip() or not expert.get("id"):
                return None
            values = [[evaluation["payload"][a["id"]][c["id"]] for c in criteria] for a in alternatives]
            if any(type(v) not in (int, float) or not np.isfinite(v) for row in values for v in row):
                return None
            submitted.append((expert, values))
        if len({e["id"] for e, _ in submitted}) != len(submitted):
            return None
        if not np.array_equal(np.mean([v for _, v in submitted], axis=0), np.asarray(matrix)):
            return None
        ids = {x["id"] for x in facts["criteria"]}
        candidates = []
        for i, a in enumerate(alternatives):
            for j, c in enumerate(criteria):
                if c["id"] not in ids:
                    continue
                observations = sorted(((e, v[i][j]) for e, v in submitted), key=lambda x: (x[1], str(x[0]["id"])))
                low, high = observations[0], observations[-1]
                if high[1] > low[1]:
                    candidates.append((c["id"], a["id"], a, c, low, high))
        if not candidates:
            return None
        # Choose a stable cell, without comparing ranges in different units.
        _, _, a, c, low, high = sorted(candidates, key=lambda x: (x[0], x[1]))[0]
        return (f"On {named(c)}, {named(low[0])} gave {named(a)} {low[1]} and "
                f"{named(high[0])} gave it {high[1]}. These submissions differ on that evaluation.")
    except (KeyError, TypeError, ValueError, IndexError):
        return None


def analyze_verified(context, facts):
    items, criteria = facts["items"], facts["criteria"]
    ordered = sorted(items, key=lambda x: (x["rank"], x["id"]))
    top = [x for x in ordered if x["rank"] == 1]
    cards = []
    def add(kind, title, text):
        cards.append({"kind": kind, "title": title, "text": text})
    # Compare two distinct profiles, including equal totals when appropriate.
    pair = next(((a, b, j) for a in top for b in ordered if a["id"] != b["id"]
                 for j in range(len(criteria)) if a["points"][j] < b["points"][j]), None)
    has_separation = any(len({x["points"][j] for x in items}) > 1 for j in range(len(criteria)))
    if not has_separation:
        add("position", "Equal positions",
            f"Every alternative receives {items[0]['points'][0]:g} points on each retained criterion.")
    elif pair:
        a, b, j = pair
        ending = "Their totals are equal." if a["score"] == b["score"] else f"{plain(a)} has the higher total."
        add("tradeoff", "A different strength", f"{plain(b)} earns more than {plain(a)} on {plain(criteria[j])}. {ending}")
    else:
        a, b = ordered[:2]
        add("position", "A criterion position",
            f"On {plain(criteria[0])}, {plain(a)} receives {a['points'][0]:g} points and {plain(b)} receives {b['points'][0]:g}.")
    first = []
    for j, c in enumerate(criteria):
        col = [x["points"][j] for x in items]
        if max(col) > min(col):
            first.append((c, [x for x in items if x["points"][j] == max(col)]))
    if not has_separation:
        add("retention", "Criteria retained",
            "The single retained criterion was constant." if len(criteria) == 1
            else f"All {len(criteria)} retained criteria were constant.")
    elif first:
        strongest = {x["id"] for _, group in first for x in group}
        if len(strongest) == 1:
            winner = next(x for x in items if x["id"] in strongest)
            add("criterion-leaders", "First-place positions",
                f"{plain(winner)} has the highest points on every distinguishing criterion.")
        else:
            c, group = first[0]
            add("criterion-leaders", "Criterion leaders",
                f"{len(strongest)} alternatives have the highest points on at least one criterion. "
                f"On {plain(c)}, that group includes {names(group)}.")
    else:
        add("criterion-leaders", "No criterion separation", "No retained criterion separates the alternatives.")
    spans = [(max(x["points"]) - min(x["points"]), x) for x in items]
    width = max(s for s, _ in spans)
    widest = [x for s, x in spans if s == width]
    if not has_separation:
        add("spread", "Equal totals",
            f"Each alternative totals {items[0]['score']:g} points across the {len(criteria)} retained criteria.")
    elif len(criteria) == 1:
        add("spread", "One retained criterion", "There is no variation across criteria to compare for each alternative.")
    elif width == 0:
        add("spread", "Uniform positions", "Each alternative receives the same points across the retained criteria.")
    else:
        add("spread", "Variation across criteria",
            f"{names(widest)} {'has' if len(widest) == 1 else 'have'} the widest range of criterion points, "
            f"from {min(widest[0]['points']):g} to {max(widest[0]['points']):g}."
            if len(widest) == 1 else
            f"{len(widest)} alternatives share the widest span of criterion points ({width:g} points).")
    paragraphs = []
    if len(top) == len(items):
        paragraphs.append("All alternatives have the same total, so the points leave the choice open.")
    elif len(top) > 1:
        paragraphs.append(f"{names(top, named)} share the highest total. The points do not choose between them.")
    if pair:
        a, b, _ = pair
        ahead = [c for j, c in enumerate(criteria) if a["points"][j] > b["points"][j]]
        behind = [c for j, c in enumerate(criteria) if a["points"][j] < b["points"][j]]
        if ahead:
            paragraphs.append(f"{named(a)} earns more than {named(b)} on {names(ahead, named)}, "
                              f"while {named(b)} earns more on {names(behind, named)}."
                              + (" Their totals are equal." if a["score"] == b["score"] else
                                 f" {named(a)} has {a['score'] - b['score']:g} more points overall."))
        else:
            paragraphs.append(f"{named(b)} earns more than {named(a)} on {names(behind, named)}. "
                              + ("Their totals are equal." if a["score"] == b["score"] else
                                 f"{named(a)} has {a['score'] - b['score']:g} more points overall."))
    elif len(top) < len(items):
        a = top[0]
        b = next(x for x in ordered if x["rank"] != 1)
        ahead = [c for j, c in enumerate(criteria) if a["points"][j] > b["points"][j]]
        equal = [c for j, c in enumerate(criteria) if a["points"][j] == b["points"][j]]
        paragraphs.append(f"{named(a)} earns more than {named(b)} on {names(ahead, named)}"
                          + (f" and equal points on {names(equal, named)}" if equal else "")
                          + f", giving it {a['score'] - b['score']:g} more points overall.")
    if facts["omittedCriteriaCount"]:
        paragraphs.append("Constant criteria were left out because at least one criterion varied.")
    elif all(len(set(x["points"][j] for x in items)) == 1 for j in range(len(criteria))):
        paragraphs.append("All criteria were constant, so the existing retention rule kept them all.")
    totals = sorted(set(x["score"] for x in items))
    gaps = [(b - a, a, b) for a, b in zip(totals, totals[1:])]
    if gaps and len(totals) > 2:
        gap, lo, hi = min(gaps)
        lower = [x for x in ordered if x["score"] == lo]
        upper = [x for x in ordered if x["score"] == hi]
        paragraphs.append(f"The closest distinct totals are {lo:g} and {hi:g}, a gap of {gap:g} points "
                          f"between {names(lower, named)} and {names(upper, named)}.")
    contrast = expert_contrast(context, facts)
    if contrast:
        paragraphs.append(contrast)
    rows = [{"key": x["id"], "label": x["name"], "rank": x["rank"], "total": x["score"]} for x in ordered]
    chart = {"key": "borda-criterion-points", "type": "heatmap", "title": "Criterion position points",
             "description": "Points from the positions on each retained criterion.",
             "scale": {"min": 1, "max": len(items), "valuePrecision": 3},
             "totalMax": len(items) * len(criteria),
             "data": {"rows": rows, "columns": [{"key": c["id"], "label": c["name"]} for c in criteria],
                      "values": [x["points"] for x in ordered]}}
    sections = [{"id": "borda-points", "title": "Points by criterion", "order": 0,
                 "description": "Compare positions and total points.", "visualizations": [chart]}]
    return {"facts": {**facts, "keyFindings": cards, "interpretationFormat": "borda-report-v2"},
            "interpretation": "\n\n".join(paragraphs), "sections": sections, "visualizations": [chart]}
