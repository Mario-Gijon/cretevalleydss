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


def _weight(value):
    return f"{_number(100 * value, 6)}%"


def _outcome(result, leaders, rival):
    items = result["items"]
    if not result["available"]:
        return ("This execution does not contain finite TOPSIS scores for all alternatives. "
                "The stored evidence is not sufficient to identify a score-based leader.")
    first = items[0]
    if len(items) == 1:
        return f"{_name(first)} is the only alternative in this result. There is no comparison to make."
    if len(leaders) > 1:
        exact = all(item["score"] == first["score"] for item in leaders)
        tie = "share the highest executed TOPSIS score" if exact else "share first place under the execution’s ranking rule"
        return (f"{_names(leaders)} {tie}. This does not distinguish a preferred alternative"
                f"{' within the leading group' if rival else ' in this execution'}.")
    margin = first["score"] - rival["score"]
    return (f"{_name(first)} leads at **{_number(first['score'])}**, ahead of "
            f"{_name(rival)} by **{_number(margin, 8)}** on the 0–1 scale. "
            "That is a difference in the TOPSIS scores, not a probability or a test of significance.")


def _weighting(criteria, evidence):
    if not criteria:
        return None
    weights = [c.get("configuredWeight") for c in criteria]
    if any(type(w) not in (int, float) or not math.isfinite(w) or not 0 <= w <= 1 for w in weights):
        return "The complete set of effective criterion weights is not available in this record."
    total = sum(weights)
    if total <= 0:
        return "This record does not provide a positive effective weight vector."
    if evidence.get("executionType") == "scenario":
        source = "These are the weights actually used by this experimental execution, not the official setup."
    else:
        source = {
            "creatorManual": "The creator set the criterion weights.",
            "expertManual": "The weights came from the experts’ weighting inputs.",
            "creatorApiModel": "The creator’s inputs were processed by a separate weighting method.",
            "expertApiModel": "The experts’ inputs were processed by a separate weighting method.",
            "creatorFuzzy": "The weights were derived from the creator’s fuzzy weighting input.",
        }.get(evidence.get("weightMode"), "These weights come from the stored execution input or its validated numerical evidence.")
    if len(criteria) == 1:
        return source + f" {_name(criteria[0])} was the only criterion, so there is no trade-off between criterion weights."
    if len(set(weights)) == 1:
        detail = f"All criteria had the same weight share ({_weight(weights[0] / total)} each). Equal weights do not mean every criterion separated the alternatives equally."
    else:
        maximum, minimum = max(weights), min(weights)
        top = [c for c, w in zip(criteria, weights) if w == maximum]
        bottom = [c for c, w in zip(criteria, weights) if w == minimum]
        detail = (f"The largest weight share was **{_weight(maximum / total)}** ({_names(top)}); "
                  f"the smallest was **{_weight(minimum / total)}** ({_names(bottom)}).")
        if minimum == 0:
            detail += " A zero-weight criterion does not contribute to the TOPSIS distances."
    return f"{source} {detail}"


def _experts(evidence, leaders, rival):
    experts = evidence.get("experts", [])
    if not experts:
        return None
    if len(experts) == 1:
        return f"{_name(experts[0])} was the only expert in the execution input. There is no between-expert comparison."
    paragraphs = [f"The execution used **{len(experts)} expert submissions**. Where experts supplied evaluations, "
                  "their inputs were averaged without individual expert weights."]
    cell = select_expert_contrast(evidence, leaders, rival)
    if cell:
        direction = cell["criterion"]["direction"]
        higher_label = "most favorable" if direction == "max" else "least favorable"
        lower_label = "least favorable" if direction == "max" else "most favorable"
        paragraphs.append(
            f"For {_name(cell['alternative'])} on {_name(cell['criterion'])}, "
            f"{_names(cell['higher'])} gave the highest value ({_number(cell['max'])}, {higher_label} here) "
            f"and {_names(cell['lower'])} the lowest ({_number(cell['min'])}, {lower_label} here). "
            "This compares only this alternative and criterion on the same recorded scale, not how generously each expert scored overall."
        )
    else:
        paragraphs.append("The comparable values retained here do not support highlighting a specific disagreement.")
    points = evidence.get("expertProjection", [])
    if points:
        minimum = min(point["distance"] for point in points)
        if all(point["distance"] == minimum for point in points):
            paragraphs.append("The recorded two-dimensional view places all expert points at the same distance from the collective point.")
        else:
            closest = [point for point in points if point["distance"] == minimum]
            paragraphs.append(f"In the recorded two-dimensional view, {_names(closest)} "
                              f"{'are' if len(closest) > 1 else 'is'} closest to the collective point.")
        paragraphs.append("This is proximity in the projected view, not closeness to a TOPSIS reference, influence on the ranking, or proof of consensus.")
    elif evidence.get("consensusEnabled") is False:
        paragraphs.append("No formal consensus test was applied.")
    return "\n\n".join(paragraphs)


def _tradeoffs(facts, leader, rival):
    clauses = []
    for criterion, a, b, favorable, _ in select_tradeoffs(facts, leader, rival):
        better, worse, better_value, worse_value = (leader, rival, a, b) if favorable else (rival, leader, b, a)
        meaning = "higher values are preferable" if criterion["direction"] == "max" else "lower values are preferable"
        w = criterion.get("configuredWeight")
        weight = f"; configured weight {_number(w)}" if w is not None else ""
        clauses.append(f"{_name(better)} has the more favorable collective value on {_name(criterion)} "
                       f"({_number(better_value)} versus {_number(worse_value)}; {meaning}{weight}).")
    if not clauses:
        return None
    return (" ".join(clauses) + " These are input comparisons within each criterion, not across criteria with "
            "different units. They describe the trade-off rather than proving that a single criterion decided the ranking.")


def _distances(facts, leader, rival):
    distances = {d["alternativeId"]: d for d in facts["idealDistances"]["items"]}
    a, b = [distances.get(item["alternativeId"]) for item in (leader, rival)]
    if not a or not b:
        return None
    fields = ("positiveDistance", "negativeDistance")
    def relationship(field, reference):
        x, y = a[field], b[field]
        if x == y:
            return f"equally far from the {reference} reference ({_number(x)} for both)"
        relation = "closer to" if x < y else "farther from"
        x_text, y_text = _number(x), _number(y)
        if x_text == y_text:
            x_text, y_text = repr(x), repr(y)
        return f"{relation} the {reference} reference ({x_text} versus {y_text})"
    dp, dn = (a[field] - b[field] for field in fields)
    if dp <= 0 <= dn and (dp or dn):
        note = "Both distances favor the leader or leave it no worse on one side."
    elif dp >= 0 >= dn and (dp or dn):
        note = "The two stored distances, taken alone, do not substantiate the displayed lead."
    elif dp and dn:
        note = "One comparison favors each alternative. The score balances the two distances."
    else:
        note = "The distances do not distinguish these two alternatives at the recorded precision."
    return (f"Compared with {_name(rival)}, {_name(leader)} is {relationship(fields[0], 'most desirable')} "
            f"and {relationship(fields[1], 'least desirable')}. {note}")


def _contributions(facts, leader):
    distance = next((d for d in facts["idealDistances"]["items"] if d["alternativeId"] == leader["alternativeId"]), None)
    if not distance:
        return None
    texts = []
    for field, intro in (("positiveSquaredContributions", "its largest gaps from the better reference were on"),
                         ("negativeSquaredContributions", "its largest separations from the worse reference were on")):
        contributions = sorted((c for c in distance[field] if c["squaredDistanceContribution"] > 0),
                               key=lambda c: (-c["squaredDistanceContribution"], c["criterionId"]))
        if contributions:
            cutoff = contributions[min(1, len(contributions) - 1)]["squaredDistanceContribution"]
            selected = [c for c in contributions if c["squaredDistanceContribution"] >= cutoff]
            texts.append(f"{intro} {_names(selected, 'criterionName')}")
    if not texts:
        return None
    return (f"For {_name(leader)}, " + "; ".join(texts) +
            ". These are parts of the squared distances, not individual shares of the final score or causes of the ranking.")


def _sensitivity(facts, evidence):
    if len(facts["criteria"]["items"]) == 1:
        return "With only one criterion, there is no remaining weight to redistribute for a sensitivity comparison."
    if evidence.get("executionType") == "scenario":
        return "This report does not apply the official run’s sensitivity samples to the experimental weights."
    finding = select_sensitivity(facts, evidence)
    if not finding:
        return "No verified weight samples are available to this report. Its stability under other preferences has not been established."
    known, eligible = finding["known"], finding["eligible"]
    coverage = (f"**{known} of {eligible}** eligible criterion–weight samples were available"
                if known < eligible else f"**{known}** criterion–weight samples were available")
    lines = [coverage + ". In each sample, one weight varied and the remaining weights were redistributed proportionally."]
    if finding["changes"]:
        for criterion, (sample, _), leaders in finding["changes"]:
            names = _names([finding["itemsById"][key] for key in sorted(leaders)])
            outcome = "becomes the sole leader" if len(leaders) == 1 else "share the lead"
            if leaders < finding["baseLeaders"] and len(leaders) == 1:
                outcome = "is the sole leader"
            lines.append(f"At **{_weight(sample['weight'])}** on {_name(criterion)}, {names} {outcome}.")
        lines.append("These examples show the leading set can change under sampled preferences.")
    else:
        lines.append("The leading set stayed the same in the available samples.")
        if finding["move"]:
            _, _, criterion, sample, item, rank = finding["move"]
            lines.append(f"At **{_weight(sample['weight'])}** on {_name(criterion)}, {_name(item)} "
                         f"moved from rank {item['technicalRank']} to rank {rank}.")
    lines.append("This says nothing about untested weight combinations or the exact point where rankings change.")
    return " ".join(lines)


def build_interpretation(facts: dict[str, Any], evidence: dict[str, Any] | None = None) -> str:
    """Render a complete Markdown report, not a visualization guide."""
    evidence = evidence or {}
    result = facts["result"]
    items, criteria = result["items"], facts["criteria"]["items"]
    leaders = leading_group(items) if result["available"] else []
    ids = {item["alternativeId"] for item in leaders}
    rival = next((item for item in items if item["alternativeId"] not in ids), None) if leaders else None
    unique_comparison = len(leaders) == 1 and rival is not None
    issue = evidence.get("issueName")
    prefix = f"For **{_escape(issue)}**, this TOPSIS execution assessed" if issue else "This TOPSIS execution assessed"
    sections = ["### General",
                f"{prefix} **{len(items)}** {'alternative' if len(items) == 1 else 'alternatives'} "
                f"using **{len(criteria)}** recorded {'criterion' if len(criteria) == 1 else 'criteria'}."]
    modes = set(evidence.get("criterionModes", {}).values())
    if modes == {"objective", "expert"}:
        sections[-1] += " It combined direct measurements supplied to the decision with expert evaluations."
    elif modes == {"objective"}:
        sections[-1] += " The inputs were recorded objective values, not expert evaluations."
    sections.append(_outcome(result, leaders, rival))
    weights = _weighting(criteria, evidence)
    if weights:
        sections.extend(["#### Preferences used", weights])
    expert_reading = _experts(evidence, leaders, rival)
    if expert_reading:
        sections.extend(["#### Where experts differed" if len(evidence["experts"]) > 1 else "#### Expert input", expert_reading])
    sections.extend(["### Alternative evaluation",
                     ("The two references combine the best and worst values seen on each criterion, after scaling criteria and applying the weights. "
                      if evidence.get("numericNormalization") else
                      "TOPSIS compares alternatives with better and worse reference profiles. ") +
                     "The references are not additional alternatives. A higher relative-closeness score balances being nearer the better reference and farther from the worse one."])
    if unique_comparison:
        leader = leaders[0]
        distance_note = _distances(facts, leader, rival)
        if distance_note:
            sections.extend(["#### Position against the reference profiles", distance_note])
        tradeoffs = _tradeoffs(facts, leader, rival)
        if tradeoffs:
            sections.extend(["#### What each alternative does better", tradeoffs])
        if len(items) > 3 and items[-1]["technicalRank"] != items[-2]["technicalRank"] and items[-1]["score"] != items[-2]["score"]:
            lowest = items[-1]
            contrasts = select_tradeoffs(facts, leader, lowest)
            counterexample = next((row for row in contrasts if not row[3] and (row[0].get("configuredWeight") or 0) > 0), None)
            if counterexample and any(row[3] for row in contrasts):
                criterion, a, b, _, _ = counterexample
                meaning = "higher is preferable" if criterion["direction"] == "max" else "lower is preferable"
                sections.append(f"Even the last-ranked alternative, {_name(lowest)}, has a more favorable value than "
                                f"{_name(leader)} on {_name(criterion)} ({_number(b)} versus {_number(a)}; {meaning}). "
                                "Being last overall does not mean being worse on every criterion.")
        contributions = _contributions(facts, leader)
        if contributions:
            sections.extend(["#### Criteria behind the reference gaps", contributions])
    elif result["available"] and len(leaders) > 1 and rival:
        sections.append(f"{_name(rival)} is the next ranked alternative outside the leading group. "
                        "A lead within that group cannot be inferred from this result.")
    if not facts["idealDistances"]["available"]:
        sections.append("The stored values do not verify the distances to the references, so no distance-based explanation is given.")
    sections.extend(["#### Sensitivity to preferences", _sensitivity(facts, evidence),
                     "The result is a comparison under the inputs recorded for this execution, not a recommendation independent of those inputs."])
    return "\n\n".join(sections)
