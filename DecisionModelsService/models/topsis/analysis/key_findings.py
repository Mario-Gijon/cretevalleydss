"""Select short, evidence-backed Summary cards for numeric TOPSIS."""

from .report_selection import leading_group, select_expert_contrast, select_sensitivity, select_tradeoffs


def _label(item):
    return " ".join((item.get("name") or "").split())


def _percent(weight):
    return f"{weight:.12%}".rstrip("%").rstrip("0").rstrip(".") + "%"


def _number(value):
    return f"{value:.6g}"


def build_key_findings(facts, evidence):
    cards = {}

    def add(kind, title, text):
        if kind not in cards and all(card["text"] != text for card in cards.values()):
            cards[kind] = {"kind": kind, "title": title, "text": text}

    result = facts["result"]
    items = result["items"]
    leaders = leading_group(items)
    leader = leaders[0] if result["available"] and len(leaders) == 1 else None
    leader_ids = {row["alternativeId"] for row in leaders}
    rival = next((row for row in items if row["alternativeId"] not in leader_ids), None)
    criteria = facts["criteria"]["items"]
    distances = facts["idealDistances"]
    distance_rows = distances["items"] if distances["available"] else []
    by_id = {row["alternativeId"]: row for row in distance_rows}
    both = [by_id.get(row["alternativeId"]) for row in (leader, rival)] if leader and rival else []

    if len(leaders) > 1:
        if len(leaders) == len(items):
            add("tie", "No single winner", "The ranking did not distinguish between the alternatives.")
        elif len(leaders) == 2:
            add("tie", "Shared lead", f"{_label(leaders[0])} and {_label(leaders[1])} share first place under the ranking rule.")
        else:
            add("tie", "Shared lead", "Several alternatives share first place under the ranking rule.")

    if leader and rival:
        tradeoffs = select_tradeoffs(facts, leader, rival)
        live = [row for row in tradeoffs if row[0].get("configuredWeight") != 0]
        if len(live) == 2 and live[0][3] and not live[1][3]:
            add("tradeoff", "A trade-off at the top",
                f"{_label(leader)} had the better result on {_label(live[0][0])}, "
                f"while {_label(rival)} did better on {_label(live[1][0])}.")
        if both and all(both):
            a, b = both
            if (b["positiveDistance"] < a["positiveDistance"] and
                    a["negativeDistance"] > b["negativeDistance"]):
                add("reference-balance", "Closer to best, farther from worst",
                    f"{_label(rival)} came closer to the best reference profile, "
                    f"but {_label(leader)} stayed farther from the worst.")
        if "tradeoff" not in cards and live and all(row[3] == live[0][3] for row in live):
            criterion, _, _, leader_better, _ = live[0]
            better, other = (leader, rival) if leader_better else (rival, leader)
            add("criterion-contrast", "A difference between the leaders",
                f"{_label(better)} did better than {_label(other)} on {_label(criterion)}.")

    sensitivity = select_sensitivity(facts, evidence)
    if sensitivity and sensitivity["changes"]:
        criterion, (sample, _), sample_leaders = sensitivity["changes"][0]
        weight = _percent(sample["weight"])
        if len(sample_leaders) == 1:
            name = _label(sensitivity["itemsById"][next(iter(sample_leaders))])
            line = f"{name} led when {_label(criterion)} was tested at {weight} of the total weight."
        else:
            line = f"First place was shared when {_label(criterion)} was tested at {weight} of the total weight."
        add("sensitivity", "A tested change at the top", line)
    elif sensitivity and sensitivity["move"]:
        _, _, criterion, sample, row, rank = sensitivity["move"]
        add("sensitivity", "A tested change in position",
            f"{_label(row)} moved from position {row['technicalRank']} to {rank} "
            f"when {_label(criterion)} was tested at {_percent(sample['weight'])}.")
    elif sensitivity:
        add("sensitivity", "Same lead in the settings tested",
            "The same alternative or tied group led across the available weight tests.")

    # Objective values are excluded by the shared expert evidence extractor.
    cell = select_expert_contrast(evidence, leaders, rival) if evidence.get("expertCells") else None
    if cell:
        a, b = _number(cell["min"]), _number(cell["max"])
        spread = f" ranged from {a} to {b}" if a != b else " differed"
        add("expert-contrast", "Expert views differed",
            f"Expert assessments of {_label(cell['alternative'])} on {_label(cell['criterion'])}{spread} on the same scale.")

    # When evidence is sparse, favor facts or limits that affect interpretation.
    if len(items) == 1:
        add("comparison-limit", "No head-to-head comparison", "There is no other alternative to compare with this result.")
    elif not result["available"]:
        add("comparison-limit", "Score gaps are unavailable", "The recorded scores do not support a complete comparison of score gaps.")

    if len(items) > 1 and criteria and all(
        len(c["evaluationsByAlternative"]) == len(items)
        and all(row["value"] is not None for row in c["evaluationsByAlternative"])
        and len({row["value"] for row in c["evaluationsByAlternative"]}) == 1
        for c in criteria
    ):
        add("equal-profiles", "Matching performance profiles",
            "The alternatives received the same combined evaluation on every criterion.")

    weighted = [c.get("configuredWeight") for c in criteria]
    if len(weighted) > 1 and all(w is not None for w in weighted):
        zero = [c for c in criteria if c["configuredWeight"] == 0]
        if zero and len(zero) < len(criteria):
            text = (f"{_label(zero[0])} had no weight and did not contribute to the TOPSIS distances."
                    if len(zero) == 1 else "The criteria with zero weight did not contribute to the TOPSIS distances.")
            add("weighting", "What did not affect the distances", text)
        elif len(set(weighted)) == 1 and weighted[0] > 0 and "equal-profiles" not in cards:
            add("weighting", "No criterion had priority in the weights",
                "The criteria had equal weights, so none was given extra weight in this evaluation.")

    if leader and rival and "tradeoff" not in cards and "reference-balance" not in cards:
        gap = leader["score"] - rival["score"]
        if gap > 0:
            value = f"{gap:.4f}".rstrip("0").rstrip(".")
            if value == "0":
                value = _number(gap)
            add("score-gap", "The margin at the top", f"The first two places are separated by {value} on the 0–1 score scale.")

    if not sensitivity:
        if len(criteria) == 1:
            add("sensitivity-limit", "No weight trade-off", "With one criterion, there is no other weight to redistribute for a sensitivity test.")
        else:
            add("sensitivity-limit", "Weight sensitivity not established",
                "No verified weight test is available for this execution, so its stability under different weights is unknown.")

    if not distance_rows:
        add("reference-limit", "The score cannot tell the whole story",
            "The recorded result does not show how closeness to the best profile and distance from the worst balanced out.")
    if not cell and len(evidence.get("experts", [])) == 1:
        add("expert-limit", "No comparison of expert views",
            "This result cannot show whether another expert would assess the alternatives the same way.")

    # These limits remain true even for historical results with no usable inputs.
    add("scope", "A comparison, not a guarantee",
        "The result compares the options as evaluated; it does not establish how they will perform in practice.")
    add("tradeoff-limit", "A ranking does not mean an option wins on every criterion",
        "The overall ordering cannot establish that the higher option did better on each individual criterion.")
    add("unlisted-limit", "Untested options are not ranked",
        "The result cannot tell how an option outside this evaluation would compare.")
    return list(cards.values())[:3]
