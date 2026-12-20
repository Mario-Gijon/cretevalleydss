"""Editorial selection for TOPSIS. Caps are for readability, not significance."""

from collections import Counter

def leading_group(items):
    if not items:
        return []
    top = items[0]
    return [item for item in items if item["technicalRank"] == top["technicalRank"]
            or (top["score"] is not None and item["score"] == top["score"])]


def select_tradeoffs(facts, leader, rival):
    rows = []
    for criterion in facts["criteria"]["items"]:
        if criterion["direction"] not in {"min", "max"}:
            continue
        by_id = {row["alternativeId"]: row for row in criterion["evaluationsByAlternative"]}
        left, right = (by_id.get(a["alternativeId"], {}) for a in (leader, rival))
        a, b = left.get("value"), right.get("value")
        x, y = left.get("relativeFavorability"), right.get("relativeFavorability")
        if a is None or b is None or x is None or y is None or a == b:
            continue
        rows.append((criterion, a, b, (a > b) == (criterion["direction"] == "max"), abs(x - y)))
    rows.sort(key=lambda r: (-(r[0].get("configuredWeight") or 0) * r[4], -r[4], r[0]["index"]))
    favorable = next((r for r in rows if r[3]), None)
    unfavorable = next((r for r in rows if not r[3]), None)
    return [row for row in (favorable, unfavorable) if row] if favorable and unfavorable else rows[:2]


def select_expert_contrast(evidence, leaders, rival):
    priority = {item["alternativeId"] for item in [*leaders, *([rival] if rival else [])]}
    return min(evidence["expertCells"], key=lambda cell: (
        cell["alternative"]["alternativeId"] not in priority,
        -(cell["criterion"].get("configuredWeight") or 0) * cell["spread"],
        -cell["spread"], cell["criterion"]["index"], cell["alternative"]["technicalRank"],
        cell["alternative"]["alternativeId"],
    ), default=None)


def select_sensitivity(facts, evidence):
    """Select exact, attributable samples. Never infer between samples."""
    stored = evidence.get("sensitivity")
    result = facts["result"]
    criteria = facts["criteria"]["items"]
    if not isinstance(stored, dict) or not result["available"] or len(criteria) < 2:
        return None
    ids, groups = stored.get("alternativeIds"), stored.get("criteria")
    by_id = {item["alternativeId"]: item for item in result["items"]}
    if not isinstance(ids, list) or set(ids) != set(by_id) or len(ids) != len(by_id) or not isinstance(groups, list):
        return None
    criteria_by_id = {item["criterionId"]: item for item in criteria}
    leaders = leading_group(result["items"])
    official_leaders = {item["alternativeId"] for item in leaders}
    official_scores = Counter(item["score"] for item in by_id.values())
    official_ranks = Counter(item["technicalRank"] for item in by_id.values())
    known, eligible, ownership_changes, moves = 0, 0, [], []
    seen = set()
    for group in groups:
        criterion_id = group.get("criterionId")
        criterion = criteria_by_id.get(criterion_id)
        if criterion is None or criterion_id in seen:
            continue
        seen.add(criterion_id)
        eligible += group["eligible"]
        changes = {}
        for sample in sorted(group["samples"], key=lambda s: s["weight"]):
            sample_leaders = frozenset(sample["leaders"])
            # A change in ordinal ordering of equal scores is not a winner change.
            if not sample_leaders or not sample_leaders <= by_id.keys() or len(sample["ranks"]) != len(ids):
                continue
            known += 1
            base_weight = criterion.get("configuredWeight")
            deviation = abs(sample["weight"] - base_weight) if base_weight is not None else sample["weight"]
            if sample_leaders != official_leaders:
                change = changes.setdefault(sample_leaders, [])
                change.append((sample, deviation))
            else:
                scores = sample.get("scores")
                if not scores or len(scores) != len(ids):
                    continue
                sample_scores, sample_ranks = Counter(scores), Counter(sample["ranks"])
                for index, key in enumerate(ids):
                    rank = sample["ranks"][index]
                    item = by_id[key]
                    if (sample_scores[scores[index]] > 1 or sample_ranks[rank] > 1
                            or official_scores[item["score"]] > 1 or official_ranks[item["technicalRank"]] > 1):
                        continue
                    change = abs(rank - item["technicalRank"])
                    if change:
                        moves.append((change, deviation, criterion, sample, item, rank))
        if changes:
            group_leaders, examples = min(changes.items(), key=lambda entry: (
                min(sample[1] for sample in entry[1]), tuple(sorted(entry[0])),
            ))
            ownership_changes.append((criterion, min(examples, key=lambda e: (e[1], e[0]["weight"])), group_leaders))
    if not known:
        return None
    ownership_changes.sort(key=lambda entry: (entry[1][1], entry[0]["index"]))
    if len(ownership_changes) > 2:
        distinct = next((entry for entry in ownership_changes[1:] if entry[2] != ownership_changes[0][2]), None)
        if distinct is not None:
            ownership_changes[1] = distinct
    move = min(moves, key=lambda m: (-m[0], m[1], m[2]["index"], m[3]["weight"], m[4]["alternativeId"]), default=None)
    return {"known": known, "eligible": eligible, "baseLeaders": official_leaders,
            "changes": ownership_changes[:2], "move": move, "itemsById": by_id}
