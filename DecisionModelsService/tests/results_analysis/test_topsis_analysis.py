from __future__ import annotations

from copy import deepcopy

import pytest

from models.topsis.analysis import analyze_issue
from models.topsis.analysis.visualizations import _ideal_distance_scatter
from models.topsis.examples import TOPSIS_REQUEST_EXAMPLES
from models.topsis.executor import execute_topsis
from schemas.model_requests import GenericModelExecutionRequest
from services.results_analysis.model_analysis import load_model_analysis_handlers


def _basic_request() -> dict:
    return deepcopy(TOPSIS_REQUEST_EXAMPLES["basic_numeric_matrix"]["value"])


def _contrasting_request() -> dict:
    request = _basic_request()
    request["context"]["alternatives"] = [
        {"id": "alt-a", "name": "Agios Georgios (Saint George Village)"},
        {"id": "alt-b", "name": "Coastal restoration and community facilities"},
        {"id": "alt-c", "name": "Traditional olive landscape"},
    ]
    request["context"]["criteria"] = [
        {"id": "quality", "name": "Long-term ecological quality and biodiversity recovery", "type": "benefit", "expressionDomain": deepcopy(request["context"]["criteria"][0]["expressionDomain"])},
        {"id": "cost", "name": "Estimated construction and maintenance cost", "type": "cost", "expressionDomain": deepcopy(request["context"]["criteria"][0]["expressionDomain"])},
        {"id": "access", "name": "Access for local residents", "type": "benefit", "expressionDomain": deepcopy(request["context"]["criteria"][0]["expressionDomain"])},
        {"id": "emissions", "name": "Lifecycle emissions", "type": "cost", "expressionDomain": deepcopy(request["context"]["criteria"][0]["expressionDomain"])},
    ]
    request["modelParameters"]["weights"] = {
        "quality": 0.5,
        "cost": 0.25,
        "access": 0.15,
        "emissions": 0.1,
    }
    request["evaluations"] = [
        {
            "expert": {"id": "expert-ana", "name": "Ana", "email": "ana@example.test"},
            "payload": {
                "alt-a": {"quality": 8, "cost": 3, "access": 5, "emissions": 4},
                "alt-b": {"quality": 7, "cost": 7, "access": 9, "emissions": 2},
                "alt-c": {"quality": 9, "cost": 8, "access": 4, "emissions": 7},
            },
        },
        {
            "expert": {"id": "expert-luis", "name": "Luis", "email": "luis@example.test"},
            "payload": {
                "alt-a": {"quality": 8, "cost": 4, "access": 6, "emissions": 4},
                "alt-b": {"quality": 8, "cost": 6, "access": 8, "emissions": 3},
                "alt-c": {"quality": 9, "cost": 7, "access": 5, "emissions": 6},
            },
        },
    ]
    return request


def _execute_and_analyze(request: dict) -> tuple[dict, dict, dict]:
    response = execute_topsis(GenericModelExecutionRequest.model_validate(request))
    assert response["success"] is True
    data = response["data"]
    standard_result = {key: value for key, value in data.items() if key != "rawOutput"}
    context = {
        "issue": request["context"]["issue"],
        "decisionSpace": {},
        "rounds": [{
            "phase": request["context"].get("consensusPhase", 0),
            "execution": {
                "input": deepcopy(request),
                "result": {
                    "standardResult": deepcopy(standard_result),
                    "rawOutput": deepcopy(data["rawOutput"]),
                },
            },
        }],
    }
    return data, context, analyze_issue(context)


def _by_key(analysis: dict) -> dict[str, dict]:
    return {item["key"]: item for item in analysis["visualizations"]}


def test_basic_execution_analysis_matches_scores_ranks_and_collective_input():
    data, _context, analysis = _execute_and_analyze(_basic_request())
    facts = analysis["facts"]
    ranked = facts["result"]["items"]

    assert [(item["alternativeId"], item["technicalRank"], item["score"]) for item in ranked] == [
        (item["alternativeId"], item["rank"], item["score"])
        for item in data["rankedAlternatives"]
    ]
    assert facts["idealDistances"]["available"] is True
    for distance in facts["idealDistances"]["items"]:
        assert distance["closeness"] == pytest.approx(
            next(item["score"] for item in ranked if item["alternativeId"] == distance["alternativeId"]),
            abs=1e-9,
        )
    distance_pairs = {
        item["name"]: (item["positiveDistance"], item["negativeDistance"])
        for item in facts["idealDistances"]["items"]
    }
    expected_distance_pairs = {
        "Supplier B": (0.04852474794154729, 0.10361970111777223),
        "Supplier A": (0.07098529268605443, 0.05180985055888611),
        "Supplier C": (0.10361970111777223, 0.04852474794154729),
    }
    for name, expected in expected_distance_pairs.items():
        assert distance_pairs[name] == pytest.approx(expected)
    for distance in facts["idealDistances"]["items"]:
        positive_contributions = distance["positiveSquaredContributions"]
        negative_contributions = distance["negativeSquaredContributions"]
        assert sum(item["squaredDistanceContribution"] for item in positive_contributions) == pytest.approx(distance["positiveSquaredDistance"], abs=1e-12)
        assert sum(item["squaredDistanceContribution"] for item in negative_contributions) == pytest.approx(distance["negativeSquaredDistance"], abs=1e-12)
        assert distance["positiveSquaredDistance"] == pytest.approx(distance["positiveDistance"] ** 2, abs=1e-12)
        assert distance["negativeSquaredDistance"] == pytest.approx(distance["negativeDistance"] ** 2, abs=1e-12)

    charts = _by_key(analysis)
    assert set(charts) == {
        "topsis-numeric-closeness",
        "topsis-collective-performance-profile",
        "topsis-numeric-ideal-distances",
        "topsis-positive-distance-contributions",
        "topsis-negative-distance-contributions",
    }
    closeness = charts["topsis-numeric-closeness"]
    assert closeness["valueAxis"] == {"min": 0, "max": 1}
    assert closeness["data"]["categories"] == [item["name"] for item in ranked]
    assert closeness["data"]["series"][0]["values"] == pytest.approx([item["score"] for item in ranked])
    assert [item["score"] for item in facts["result"]["items"]] == pytest.approx([item["score"] for item in data["rankedAlternatives"]])
    profile = charts["topsis-collective-performance-profile"]
    assert profile["data"]["rows"] == [{"key": item["alternativeId"], "label": item["name"]} for item in ranked]
    assert [item["direction"] for item in profile["data"]["columns"]] == ["max", "min", "max"]
    assert profile["data"]["details"][0][0]["inputEvaluation"] == data["collectiveEvaluations"][ranked[0]["alternativeId"]]["crit-quality"]
    scatter = charts["topsis-numeric-ideal-distances"]["data"]["series"][0]["points"]
    assert [point["details"]["relative closeness"] for point in scatter] == pytest.approx([item["score"] for item in ranked])
    positive = charts["topsis-positive-distance-contributions"]
    assert positive["stacked"] is True
    assert positive["data"]["categories"] == [item["name"] for item in ranked]
    assert positive["data"]["series"][0]["values"] == pytest.approx([
        item["positiveSquaredContributions"][0]["squaredDistanceContribution"]
        for item in facts["idealDistances"]["items"]
    ])
    assert analysis["sections"] == [
        {"id": section["id"], "title": section["title"], "description": section["description"], "order": section["order"], "visualizations": section["visualizations"]}
        for section in analysis["sections"]
    ]


def test_mixed_direction_weighted_execution_and_long_names_change_interpretation():
    _data, context, analysis = _execute_and_analyze(_contrasting_request())
    facts = analysis["facts"]
    assert [item["direction"] for item in facts["criteria"]["items"]] == ["max", "min", "max", "min"]
    assert [item["configuredWeight"] for item in facts["criteria"]["items"]] == [0.5, 0.25, 0.15, 0.1]
    assert "Agios Georgios (Saint George Village)" in analysis["interpretation"] or "Agios Georgios (Saint George Village)" in str(facts)
    assert "had the lower value for" in analysis["interpretation"]
    assert "50%" in analysis["interpretation"]
    assert "best reference profile" in analysis["interpretation"]
    assert "worst" in analysis["interpretation"]
    profile = _by_key(analysis)["topsis-collective-performance-profile"]
    assert len(profile["data"]["columns"]) == 4
    assert len(profile["data"]["rows"]) == 3
    assert [item["name"] for item in facts["result"]["items"]] != ["Supplier B", "Supplier A", "Supplier C"]
    assert analysis["interpretation"] == analyze_issue(context)["interpretation"]


def test_exact_score_ties_are_reported_without_inventing_a_preference():
    request = _basic_request()
    request["evaluations"] = [
        {
            "expert": {"id": f"expert-{index}", "name": f"Expert {index}", "email": f"{index}@example.test"},
            "payload": {
                "alt-supplier-a": {"crit-quality": 8, "crit-cost": 4, "crit-delivery": 6},
                "alt-supplier-b": {"crit-quality": 8, "crit-cost": 4, "crit-delivery": 6},
                "alt-supplier-c": {"crit-quality": 6 + index, "crit-cost": 8, "crit-delivery": 3},
            },
        }
        for index in range(2)
    ]
    _data, _context, analysis = _execute_and_analyze(request)
    ties = analysis["facts"]["result"]["exactScoreTies"]
    assert any({item["alternativeId"] for item in group["alternatives"]} == {"alt-supplier-a", "alt-supplier-b"} for group in ties)
    assert "received the same highest score" in analysis["interpretation"]
    assert "comes out ahead" not in analysis["interpretation"]
    scatter = _by_key(analysis)["topsis-numeric-ideal-distances"]["data"]["series"][0]["points"]
    shared = next(point for point in scatter if "Coincident alternatives" in point["label"])
    assert "Supplier A" in shared["label"] and "Supplier B" in shared["label"]
    assert "alternatives at this coordinate" in shared["details"]


def test_nearby_distance_points_remain_at_their_coordinates_and_name_each_other():
    facts = {
        "result": {"available": True, "items": [
            {"alternativeId": "a", "name": "Coastal choice", "technicalRank": 1, "score": 2 / 3},
            {"alternativeId": "b", "name": "Village choice", "technicalRank": 2, "score": 2 / 3},
            {"alternativeId": "c", "name": "Forest choice", "technicalRank": 3, "score": 0.25},
        ]},
        "idealDistances": {"available": True, "items": [
            {"alternativeId": "a", "name": "Coastal choice", "technicalRank": 1, "closeness": 2 / 3, "positiveDistance": 1.0, "negativeDistance": 2.0},
            {"alternativeId": "b", "name": "Village choice", "technicalRank": 2, "closeness": 2 / 3, "positiveDistance": 1.005, "negativeDistance": 2.01},
            {"alternativeId": "c", "name": "Forest choice", "technicalRank": 3, "closeness": 0.25, "positiveDistance": 3.0, "negativeDistance": 1.0},
        ]},
        "criteria": {"items": []},
    }

    scatter = _ideal_distance_scatter(facts)
    points = scatter["data"]["series"][0]["points"]
    coastal, village = points[:2]
    assert len(points) == 3
    assert (coastal["x"], coastal["y"]) == (1.0, 2.0)
    assert (village["x"], village["y"]) == (1.005, 2.01)
    assert "Village choice" in coastal["details"]["nearby alternatives at their own coordinates"]
    assert "Coastal choice" in village["details"]["nearby alternatives at their own coordinates"]


def test_missing_distance_diagnostics_preserve_scores_and_performance_views():
    _data, context, _analysis = _execute_and_analyze(_basic_request())
    del context["rounds"][0]["execution"]["result"]["rawOutput"]["matrix_used"]
    analysis = analyze_issue(context)

    assert analysis["facts"]["idealDistances"]["available"] is False
    assert set(_by_key(analysis)) == {
        "topsis-numeric-closeness",
        "topsis-collective-performance-profile",
    }
    assert [item["score"] for item in analysis["facts"]["result"]["items"]]


def test_cleaned_constant_criterion_is_mapped_back_before_distance_validation():
    request = _basic_request()
    for evaluation in request["evaluations"]:
        for alternative_values in evaluation["payload"].values():
            alternative_values["crit-delivery"] = 5
    data, _context, analysis = _execute_and_analyze(request)

    assert len(data["rawOutput"]["matrix_used"][0]) == 2
    assert analysis["facts"]["idealDistances"]["available"] is True
    delivery = next(item for item in analysis["facts"]["criteria"]["items"] if item["criterionId"] == "crit-delivery")
    assert delivery["hasObservedVariation"] is False
    assert delivery["relativeFavorability"] == [0.5, 0.5, 0.5]
    for distance in analysis["facts"]["idealDistances"]["items"]:
        delivery_contribution = next(
            item for item in distance["positiveSquaredContributions"]
            if item["criterionId"] == "crit-delivery"
        )
        assert delivery_contribution["squaredDistanceContribution"] == 0


def test_non_finite_scores_omit_score_and_distance_charts_without_losing_input_facts():
    _data, context, _analysis = _execute_and_analyze(_basic_request())
    standard = context["rounds"][0]["execution"]["result"]["standardResult"]
    raw = context["rounds"][0]["execution"]["result"]["rawOutput"]
    first_id = standard["rankedAlternatives"][0]["alternativeId"]
    input_ids = [item["id"] for item in context["rounds"][0]["execution"]["input"]["context"]["alternatives"]]
    standard["rankedAlternatives"][0]["score"] = None
    raw["collective_scores"][input_ids.index(first_id)] = float("nan")

    analysis = analyze_issue(context)
    assert analysis["facts"]["result"]["available"] is False
    assert analysis["facts"]["criteria"]["available"] is True
    assert "topsis-numeric-ranking-scores" not in _by_key(analysis)
    assert "topsis-collective-performance-profile" in _by_key(analysis)
    assert "topsis-numeric-ideal-distances" not in _by_key(analysis)
    assert "do not establish which alternative leads" in analysis["interpretation"]


def test_single_alternative_execution_does_not_claim_a_finite_score():
    request = _basic_request()
    request["context"]["alternatives"] = request["context"]["alternatives"][:1]
    for evaluation in request["evaluations"]:
        evaluation["payload"] = {"alt-supplier-a": evaluation["payload"]["alt-supplier-a"]}
    # New executions require two alternatives. Historical single-row results
    # remain readable without inventing a finite score.
    response = execute_topsis(GenericModelExecutionRequest.model_validate(request))
    from fastapi.responses import JSONResponse
    assert isinstance(response, JSONResponse)
    alternative = request["context"]["alternatives"][0]
    row = list(request["evaluations"][0]["payload"][alternative["id"]].values())
    context = {"rounds": [{"phase": 0, "execution": {
        "input": request, "result": {
            "standardResult": {"rankedAlternatives": [{"alternativeId": alternative["id"],
                "name": alternative["name"], "rank": 1, "score": None}],
                "collectiveEvaluations": {alternative["id"]: dict(zip(
                    [item["id"] for item in request["context"]["criteria"]], row))}},
            "rawOutput": {"collective_matrix": [row], "matrix_used": [row],
                          "collective_scores": [None], "collective_ranking": [0]},
        },
    }}]}
    analysis = analyze_issue(context)
    assert analysis["facts"]["result"]["available"] is False
    assert "topsis-numeric-ranking-scores" not in _by_key(analysis)
    assert "topsis-numeric-ideal-distances" not in _by_key(analysis)


def test_model_analysis_loader_discovers_standard_topsis_handler():
    handlers = load_model_analysis_handlers("topsis")
    assert handlers is not None
    assert callable(handlers["analyze_issue"])


def test_interpretation_separates_credentials_weights_tradeoffs_and_projected_distances():
    request = _contrasting_request()
    issue = request["context"]["issue"]
    issue["criteriaWeighting"] = {"mode": "creatorManual"}
    _, context, analysis = _execute_and_analyze(request)
    report = analysis["interpretation"]
    assert report.startswith("### General\n\n")
    assert report.index("The most weight") < report.index("### Alternative evaluation")
    assert "The creator set the weights." in report
    assert "2 expert submissions" in report
    assert "its highest" in report and "its lowest value" in report
    assert report.count("comes out ahead") == 1
    assert "recorded two-dimensional view" in report
    assert "not a measure of influence or consensus" in report
    assert "ana@" not in report and "luis@" not in report
    assert "weight settings" not in report
    assert report == analyze_issue(context)["interpretation"]


def test_interpretation_one_criterion_one_expert_degenerate():
    request = _basic_request()
    criterion = request["context"]["criteria"][0]
    key = criterion["id"]
    request["context"]["criteria"] = [criterion]
    request["modelParameters"]["weights"] = {key: 1}
    request["evaluations"] = [request["evaluations"][0]]
    request["evaluations"][0]["payload"] = {
        a["id"]: {key: 5} for a in request["context"]["alternatives"]
    }
    _, _, analysis = _execute_and_analyze(request)
    report = analysis["interpretation"]
    assert "received the same highest score" in report
    assert "only expert evaluation" in report
    assert "no other weight to redistribute" in report
    assert "### Alternative evaluation" not in report


def test_interpretation_sensitivity_uses_exact_samples_and_excludes_other_execution():
    data, context, analysis = _execute_and_analyze(_basic_request())
    ranked = analysis["facts"]["result"]["items"]
    first = ranked[0]["alternativeId"]
    second = ranked[1]["alternativeId"]
    by_id = {i["alternativeId"]: i for i in ranked}
    ids = [item["id"] for item in context["rounds"][0]["execution"]["input"]["context"]["alternatives"]]
    execution = context["rounds"][0]["execution"]
    a, b = [ids.index(key) for key in (first, second)]
    ranks = [by_id[key]["technicalRank"] for key in ids]
    scores = [by_id[key]["score"] for key in ids]
    new_ranks, new_scores = ranks[:], scores[:]
    new_ranks[a], new_ranks[b] = new_ranks[b], new_ranks[a]
    new_scores[a], new_scores[b] = new_scores[b], new_scores[a]
    execution["interpretationEvidence"] = {"executionType": "base", "sensitivity": {
        "alternativeIds": ids, "criteria": [{"criterionId": "crit-quality", "eligible": 11, "samples": [
            {"weight": 0.1, "leaders": [second], "ranks": new_ranks, "scores": new_scores},
            {"weight": 0.5, "leaders": [first], "ranks": ranks, "scores": scores},
        ]}],
    }}
    sampled = analyze_issue(context)
    report = sampled["interpretation"]
    assert any("10%" in row["text"] and row["kind"] == "sensitivity" for row in _key_findings(sampled))
    assert "2 of 11" in report and "10%" in report
    assert f"**{by_id[second]['name']}** led" in report
    assert "not the exact weight where it switches" in report
    execution["interpretationEvidence"]["executionType"] = "scenario"
    scenario = analyze_issue(context)
    report = scenario["interpretation"]
    assert all(row["kind"] != "sensitivity" for row in _key_findings(scenario))
    assert "This scenario uses its own weights" in report
    assert "weight settings" not in report
    assert "2 of 11" not in report



def test_interpretation_omits_incomparable_expert_values_and_never_promotes_a_tolerant_tie():
    from models.topsis.analysis.interpretation import build_interpretation

    _, context, analysis = _execute_and_analyze(_contrasting_request())
    execution = context["rounds"][0]["execution"]
    for criterion in execution["input"]["context"]["criteria"]:
        criterion["expressionDomain"]["typeKey"] = "linguistic"
    report = analyze_issue(context)["interpretation"]
    assert "expert submissions" in report
    assert "its lowest value" not in report
    facts = analysis["facts"]
    first, second = facts["result"]["items"][:2]
    second["technicalRank"] = first["technicalRank"]
    report = build_interpretation(facts)
    assert "share first place under the ranking rule" in report
    assert "comes out ahead" not in report and "### Alternative evaluation" not in report


def test_interpretation_handles_older_rank_only_record_without_execution_input():
    analysis = analyze_issue({"rounds": [{"phase": 0, "execution": {"result": {
        "standardResult": {"rankedAlternatives": [{"alternativeId": "a", "name": "A", "rank": 1}]},
    }}}]})
    assert "do not establish which alternative leads" in analysis["interpretation"]
    assert "expert submissions" not in analysis["interpretation"]
    assert "### Alternative evaluation" not in analysis["interpretation"]


def test_narrative_uses_extra_precision_only_to_avoid_false_ties():
    from models.topsis.analysis.interpretation import _pair

    assert _pair(0.588685754, 0.557994804) == ("0.5887", "0.558")
    assert _pair(0.500011, 0.500012) == ("0.500011", "0.500012")
    assert _pair(0.5, 0.5) == ("0.5", "0.5")


def test_narrative_explains_the_two_distances_without_numeric_clutter():
    from models.topsis.analysis.interpretation import _distances

    a, b = {"alternativeId": "a", "name": "Heraclion"}, {"alternativeId": "b", "name": "Viannos"}
    distances = [
        {**a, "positiveDistance": 0.075, "negativeDistance": 0.1074},
        {**b, "positiveDistance": 0.0673, "negativeDistance": 0.085},
    ]
    facts = {"idealDistances": {"available": True, "items": distances}}
    text = _distances(facts, a, b)
    assert "**Viannos** came closer to the best reference" in text
    assert "**Heraclion** stayed farther from the worst" in text
    assert "0.075" not in text and "0.085" not in text
    distances[0]["negativeDistance"] = 0.08
    assert _distances(facts, a, b) is None


def test_interpretation_escapes_all_markdown_data_at_the_boundary():
    from models.topsis.analysis.interpretation import _escape
    # Raw HTML, explicit links, autolinks, formatting and headings are literal data.
    label = "<img src=x> [click](https://bad.test)\n# **Heading** | one@two.test"
    assert _escape(label) == (
        r"\<img src\=x\> \[click\]\(https\:\/\/bad\.test\) "
        r"\# \*\*Heading\*\* \| one\@two\.test"
    )


def _key_findings(analysis):
    cards = analysis["facts"]["keyFindings"]
    assert len(cards) == len({row["kind"] for row in cards}) == len({row["text"] for row in cards}) == 3
    assert all(row["title"] and row["text"] for row in cards)
    return cards


def test_key_findings_real_tradeoffs_and_no_unobserved_sensitivity():
    request = _contrasting_request()
    request["context"]["issue"]["criteriaWeighting"] = {"mode": "creatorApiModel"}
    _, context, analysis = _execute_and_analyze(request)
    cards = _key_findings(analysis)
    assert cards == _key_findings(analyze_issue(context))
    assert "tradeoff" in {row["kind"] for row in cards}
    assert "sensitivity" not in {row["kind"] for row in cards}
    assert all("@" not in row["text"] for row in cards)
    print("NO STORED SENSITIVITY:", [(row["title"], row["text"]) for row in cards])


def test_key_findings_homogeneous_profiles_and_no_arbitrary_winner():
    request = _basic_request()
    criterion = request["context"]["criteria"][0]
    key = criterion["id"]
    request["context"]["criteria"] = [criterion]
    request["modelParameters"]["weights"] = {key: 1}
    request["evaluations"] = [request["evaluations"][0]]
    request["evaluations"][0]["payload"] = {a["id"]: {key: 5} for a in request["context"]["alternatives"]}
    _, _, analysis = _execute_and_analyze(request)
    cards = _key_findings(analysis)
    assert [row["kind"] for row in cards] == ["tie", "equal-profiles", "sensitivity-limit"]
    print("HOMOGENEOUS:", [(row["title"], row["text"]) for row in cards])


def test_key_findings_technical_tie_is_not_claimed_to_be_identical():
    from models.topsis.analysis.key_findings import build_key_findings
    _, _, analysis = _execute_and_analyze(_basic_request())
    facts = analysis["facts"]
    first, second = facts["result"]["items"][:2]
    assert first["score"] != second["score"]
    second["technicalRank"] = first["technicalRank"]
    cards = build_key_findings(facts, {})
    assert len(cards) == len({card["kind"] for card in cards}) == 3
    assert cards[0]["text"] == f"{first['name']} and {second['name']} share first place under the ranking rule."
    assert all("same score" not in card["text"] for card in cards)
    print("TECHNICAL TIE:", [(row["title"], row["text"]) for row in cards])


def test_key_findings_historical_single_rank_without_evidence():
    analysis = analyze_issue({"rounds": [{"phase": 0, "execution": {"result": {
        "standardResult": {"rankedAlternatives": [{"alternativeId": "a", "name": "A", "rank": 1}]},
    }}}]})
    cards = _key_findings(analysis)
    assert [row["kind"] for row in cards] == ["comparison-limit", "sensitivity-limit", "reference-limit"]


def test_key_findings_do_not_treat_objective_cells_as_expert_disagreement():
    request = _contrasting_request()
    _, context, _ = _execute_and_analyze(request)
    for criterion in context["rounds"][0]["execution"]["input"]["context"]["criteria"]:
        criterion["evaluationMode"] = "objective"
    cards = _key_findings(analyze_issue(context))
    assert all(row["kind"] != "expert-contrast" for row in cards)
    assert any(row["kind"] == "tradeoff" for row in cards)
