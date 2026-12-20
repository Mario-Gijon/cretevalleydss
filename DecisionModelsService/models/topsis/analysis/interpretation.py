from __future__ import annotations

import math
import re
from typing import Any

from .report_selection import leading_group, select_expert_contrast, select_sensitivity, select_tradeoffs


def _escape(value: Any) -> str:
    """Treat all data as text (including GFM autolink punctuation)."""
    return re.sub(r"([!-/:-@\[-\x60{-~])", r"\\\1", " ".join(str(value).split()))


def _number(value: float, digits: int = 4) -> str:
    rendered = f"{value:.{digits}f}".rstrip("0").rstrip(".") or "0"
    return f"{value:.6g}" if value != 0 and rendered in {"0", "-0"} else rendered


def _name(item, field="name"):
    return f"**{_escape(item[field])}**"


def _names(items, field="name"):
    names = [_name(item, field) for item in items[:3]]
    if len(items) > 3:
        names.append(f"{len(items) - 3} others")
    return ", ".join(names[:-1]) + f" and {names[-1]}" if len(names) > 1 else names[0]


def _pair(left: float, right: float) -> tuple[str, str]:
    """Only add decimal places when rounding would hide a real difference."""
    for digits in range(4, 13):
        a, b = _number(left, digits), _number(right, digits)
        if left == right or a != b:
            return a, b
    return repr(left), repr(right)


def _weight(value):
    return f"{_number(100 * value)}%"


def _outcome(result, leaders, rival):
    if not result["available"]:
        return "The recorded scores are incomplete, so they do not establish which alternative leads."
    first = result["items"][0]
    if rival is None and len(leaders) == 1:
        return f"{_name(first)} was the only alternative, so there is no other option to compare it with."
    if len(leaders) > 1:
        exact = all(item["score"] == first["score"] for item in leaders)
        tie = ("received the same highest score" if exact else
               "share first place under the ranking rule, despite different scores")
        note = f"{_name(rival)} is the next alternative outside that tie." if rival else "The result does not separate them."
        return f"{_names(leaders)} {tie}. {note}"
    a, b = _pair(first["score"], rival["score"])
    return f"{_name(first)} comes out ahead of {_name(rival)} ({a} to {b})."


def _weighting(criteria, evidence):
    if not criteria:
        return None
    weights = [c.get("configuredWeight") for c in criteria]
    if any(type(w) not in (int, float) or not math.isfinite(w) or not 0 <= w <= 1 for w in weights):
        return None
    total = sum(weights)
    if total <= 0:
        return None
    source = {
        "creatorManual": "The creator set the weights",
        "expertManual": "The experts supplied the weights",
        "creatorApiModel": "A separate weighting method turned the creator’s input into weights",
        "expertApiModel": "A separate weighting method turned the experts’ input into weights",
        "creatorFuzzy": "The weights reflect the creator’s fuzzy weighting input",
    }.get(evidence.get("weightMode"))
    if evidence.get("executionType") == "scenario":
        source = "This scenario uses its own weights"
    if len(criteria) == 1:
        return f"With {_name(criteria[0])} as the only criterion, there is no other weight to redistribute."
    if len(set(weights)) == 1:
        detail = f"Every criterion carried the same weight ({_weight(weights[0] / total)} each)."
    else:
        largest = max(weights)
        top = [c for c, w in zip(criteria, weights) if w == largest]
        detail = (f"The most weight went to {_names(top)} "
                  f"({_weight(largest / total)}{' each' if len(top) > 1 else ''}).")
        if min(weights) == 0:
            detail += " Criteria with zero weight did not contribute to the distances."
    return f"{source}. {detail}" if source else detail


def _experts(evidence, leaders, rival):
    experts = evidence.get("experts", [])
    if not experts:
        return []
    if len(experts) == 1:
        return [f"{_name(experts[0])} provided the only expert evaluation in this result."]
    paragraph = f"The result draws on {len(experts)} expert submissions, averaged without giving any expert more weight."
    cell = select_expert_contrast(evidence, leaders, rival)
    if cell:
        cost = cell["criterion"]["direction"] == "min"
        high, low = _pair(cell["max"], cell["min"])
        low_names, high_names = _names(cell["lower"]), _names(cell["higher"])
        paragraph += (
            f" They did not always see things the same way: for {_name(cell['alternative'])}, "
            f"{low_names} gave {_name(cell['criterion'])} its lowest value ({low}), and "
            f"{high_names} its highest ({high})."
            f"{' On this cost criterion, the lower value is more favorable.' if cost else ''}"
        )
    paragraphs = [paragraph]
    points = evidence.get("expertProjection", [])
    if points:
        minimum = min(point["distance"] for point in points)
        closest = [point for point in points if point["distance"] == minimum]
        if len(closest) < len(points):
            paragraphs.append(
                f"In the recorded two-dimensional view, {_names(closest)} "
                f"{'are' if len(closest) > 1 else 'is'} closest to the collective point. "
                "That is a resemblance in the plot, not a measure of influence or consensus."
            )
    return paragraphs


def _tradeoffs(rows, leader, rival):
    clauses = []
    for criterion, a, b, favorable, _ in rows:
        option, better, worse = (leader, a, b) if favorable else (rival, b, a)
        value, comparator = _pair(better, worse)
        verb = "had the lower value" if criterion["direction"] == "min" else "had the higher value"
        clauses.append(f"{_name(option)} {verb} for {_name(criterion)} ({value} versus {comparator})")
    if len(clauses) == 1:
        return clauses[0] + "."
    if len(clauses) == 2:
        if rows[0][3] != rows[1][3]:
            return f"The trade-off is visible in the collective evaluations. {clauses[0]}, while {clauses[1]}."
        return f"Two differences in the collective evaluations point the same way: {clauses[0]}; {clauses[1]}."
    return None


def _distances(facts, leader, rival):
    if not facts["idealDistances"]["available"]:
        return None
    by_id = {d["alternativeId"]: d for d in facts["idealDistances"]["items"]}
    a, b = [by_id.get(item["alternativeId"]) for item in (leader, rival)]
    if not a or not b:
        return None
    dp, dn = (a[field] - b[field] for field in ("positiveDistance", "negativeDistance"))
    lead_name, rival_name = _name(leader), _name(rival)
    if dp > 0 and dn > 0:
        return (f"{rival_name} came closer to the best reference profile, but {lead_name} stayed farther "
                "from the worst. TOPSIS considers both distances together, which explains the higher score.")
    if dp < 0 and dn < 0:
        return (f"{lead_name} was closer to the best reference profile, even though {rival_name} "
                "stayed farther from the worst. Taking both distances together, TOPSIS favored "
                f"{lead_name} in this comparison.")
    if dp < 0 and dn > 0:
        return (f"Both comparisons point the same way: {lead_name} was closer to the best reference "
                f"profile and farther from the worst than {rival_name}.")
    if dp == 0 and dn > 0:
        return (f"Both were equally close to the best reference profile. What sets {lead_name} apart "
                "is that it stayed farther from the worst.")
    if dp < 0 and dn == 0:
        return (f"Both were equally far from the worst reference profile, but {lead_name} came closer "
                "to the best.")
    # Do not explain a lead with distances that do not support it.
    return None


def _distance_detail(facts, leader, already_used):
    distance = next((d for d in facts["idealDistances"]["items"] if d["alternativeId"] == leader["alternativeId"]), None)
    if not distance:
        return None

    def leading_component(field):
        values = distance[field]
        maximum = max((c["squaredDistanceContribution"] for c in values), default=0)
        if maximum <= 0:
            return []
        tied = [c for c in values if c["squaredDistanceContribution"] == maximum]
        return tied if not any(c["criterionId"] in already_used for c in tied) else []

    best = leading_component("positiveSquaredContributions")
    worst = leading_component("negativeSquaredContributions")
    parts = []
    if best:
        parts.append(f"{_names(best, 'criterionName')} stood out in the gap to the best reference")
    if worst:
        parts.append(f"{_names(worst, 'criterionName')} stood out in the separation from the worst")
    if not parts:
        return None
    return "Looking at what makes up those distances, " + ", while ".join(parts) + "."


def _sensitivity(facts, evidence):
    if evidence.get("executionType") == "scenario":
        return None
    finding = select_sensitivity(facts, evidence)
    if not finding:
        return None
    known, eligible = finding["known"], finding["eligible"]
    coverage = (f"{known} of {eligible} eligible weight settings were available"
                if known < eligible else f"{known} weight settings were checked")
    setup = f"Here, {coverage}, varying one criterion at a time and sharing the remaining weight in the original proportions."
    parts = []
    for criterion, (sample, _), leaders in finding["changes"]:
        names = _names([finding["itemsById"][key] for key in sorted(leaders)])
        outcome = "led" if len(leaders) == 1 else "shared the lead"
        parts.append(f"At {_weight(sample['weight'])} for {_name(criterion)}, {names} {outcome}.")
    if parts:
        return ("The order at the top depends on which preferences are used. " + " ".join(parts) + " " + setup
                + " These examples show where the lead changed in the sampled results, not the exact weight where it switches.")
    stable = "The same alternative or tied group stayed at the top in the available samples."
    if finding["move"]:
        _, _, criterion, sample, item, rank = finding["move"]
        stable += (f" There was movement further down: at {_weight(sample['weight'])} for {_name(criterion)}, "
                   f"{_name(item)} went from position {item['technicalRank']} to {rank}.")
    return f"{stable} {setup} Untested combinations may behave differently."


def build_interpretation(facts: dict[str, Any], evidence: dict[str, Any] | None = None) -> str:
    """Connect the evidence into a result narrative, not a method tutorial."""
    evidence = evidence or {}
    result = facts["result"]
    items, criteria = result["items"], facts["criteria"]["items"]
    leaders = leading_group(items) if result["available"] else []
    ids = {item["alternativeId"] for item in leaders}
    rival = next((item for item in items if item["alternativeId"] not in ids), None) if leaders else None
    issue = evidence.get("issueName")
    opening = _outcome(result, leaders, rival)
    context = f"**{_escape(issue)}** compared {len(items)} alternatives. " if issue and len(items) > 1 else ""
    modes = set(evidence.get("criterionModes", {}).values())
    if modes == {"objective", "expert"}:
        opening += " The decision combines direct measurements with expert evaluations."
    elif modes == {"objective"}:
        opening += " The decision uses direct measurements rather than expert evaluations."
    sections = ["### General", context + opening]
    weights = _weighting(criteria, evidence)
    if weights:
        sections.append(weights)
    sections.extend(_experts(evidence, leaders, rival))

    evaluation = []
    if len(leaders) == 1 and rival:
        leader = leaders[0]
        rows = select_tradeoffs(facts, leader, rival)
        tradeoff = _tradeoffs(rows, leader, rival)
        if tradeoff:
            evaluation.append(tradeoff)
        distance = _distances(facts, leader, rival)
        if distance:
            detail = _distance_detail(facts, leader, {row[0]["criterionId"] for row in rows})
            evaluation.append(" ".join(filter(None, (distance, detail))))
        elif not facts["idealDistances"]["available"]:
            evaluation.append("The stored comparisons do not verify the distances to the reference profiles.")
    sensitivity = _sensitivity(facts, evidence)
    if sensitivity:
        evaluation.append(sensitivity)
    if evaluation:
        sections.extend(["### Alternative evaluation", *evaluation])
    return "\n\n".join(sections)
