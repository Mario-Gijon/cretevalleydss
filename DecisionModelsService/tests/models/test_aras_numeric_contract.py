from copy import deepcopy
from fractions import Fraction as F
from itertools import permutations

import numpy as np
import pytest
from pyDecision.algorithm import aras_method

from models.aras.analysis import analyze_issue
from models.aras.examples import ARAS_REQUEST_EXAMPLES
from models.aras.executor import execute_aras
from models.aras.numeric_contract import ArasDomainError, numeric_aras
from models.aras.sensitivity import weight_samples
from schemas.model_requests import GenericModelExecutionRequest


def oracle(x, weights, directions):
    # Independent column-wise construction, including the observed ideal row.
    x = [[F(str(v)) for v in row] for row in x]
    w = [F(str(v)) for v in weights]
    contributions = []
    for j, direction in enumerate(directions):
        col = [row[j] for row in x]
        if not w[j] or len(set(col)) == 1:
            continue
        ideal = max(col) if direction == "max" else min(col)
        values = [ideal] + col
        if direction == "min":
            values = [1 / v for v in values]
        total = sum(values)
        contributions.append([v * w[j] / total for v in values])
    if not contributions:
        return [F(1)] * len(x)
    sums = [sum(row) for row in zip(*contributions)]
    return [v / sums[0] for v in sums[1:]]


def calculate(x, w, d, ids=None):
    ids = ids or [chr(65+i) for i in range(len(x))]
    return numeric_aras(x, w, d, ids, [f"c{j}" for j in range(len(w))])


@pytest.mark.parametrize("x,w,d", [
    ([[8,5],[6,4],[4,6]], [.6,.4], ["max","min"]),
    ([[7,5],[7,6],[3,7]], [.5,.5], ["max","min"]),
    ([[2,2],[4,4],[8,8]], [.5,.5], ["max","min"]),
    ([[0,4],[2,2],[1,3]], [.4,.6], ["max","min"]),
    ([[0,-2],[0,-2]], [.5,.5], ["max","min"]),
    ([[-1,0],[1,2]], [0,1], ["min","max"]),
    ([[4],[4]], [1], ["max"]),
])
def test_oracle_and_permutations(x, w, d):
    expected = oracle(x, w, d)
    ids = [chr(65+i) for i in range(len(x))]
    for perm in permutations(range(len(x))):
        e, u, scores, order = calculate([x[i] for i in perm], w, d, [ids[i] for i in perm])
        assert [F(v) for v in e["exactScores"]] == [expected[i] for i in perm]
        assert e["ranks"] == [1 + sum(s > expected[i] for s in expected) for i in perm]
        assert order == sorted(range(len(perm)), key=lambda k: (-expected[perm[k]], ids[perm[k]]))
    for perm in permutations(range(len(w))):
        e, _, _, _ = calculate([[r[j] for j in perm] for r in x], [w[j] for j in perm], [d[j] for j in perm])
        assert [F(v) for v in e["exactScores"]] == expected


def test_observed_ideal_reference_and_provider_variant():
    x = [[8,5],[6,4],[4,6]]
    e, u, scores, order = calculate(x, [.6,.4], ["max","min"])
    assert list(map(F, e["exactScores"])) == [F(12,13), F(11,13), F(22,39)]
    assert F(u["exactIdealTotal"]) == F(3,10)
    assert list(map(F, u["exactTotals"])) == [F(18,65), F(33,130), F(11,65)]
    assert u["ideal"] == [8,4] and order == [0,1,2]
    # The provider uses the same ideal for this regular numeric input.
    provider = aras_method(np.array(x, dtype=float), [.6,.4], ["max","min"], graph=False, verbose=False)
    assert provider[:, 1] == pytest.approx(scores)
    assert max(scores) < 1


@pytest.mark.parametrize("x,d", [([[0],[2]],["min"]), ([[-1],[2]],["min"]),
                                  ([[-1],[2]],["max"]), ([[0],[-1]],["max"])])
def test_domain_errors(x, d):
    with pytest.raises(ArasDomainError):
        calculate(x, [1], d)


def test_constants_inactive_flat_and_exact_ties():
    e, u, _, _ = calculate([[-1,0,2,7],[1,0,4,7]], [0,0,.7,.3], ["min","min","max","min"])
    assert u["criterionStates"] == ["inactive","inactive","active","constant"]
    assert u["retainedIndices"] == [2]
    assert e["exactScores"] == ["1/2","1/1"]
    e, u, _, _ = calculate([[3,4],[3,4]], [.5,.5], ["max","min"])
    assert u["scaleDefined"] and e["exactScores"] == ["1/1","1/1"]
    assert e["status"] == "no-discrimination" and e["leaderIndices"] == []
    e, u, _, _ = calculate([[0,-1],[0,-1]], [.5,.5], ["max","min"])
    assert not u["scaleDefined"] and u["exactIdealTotal"] is None
    assert e["exactScores"] == ["1/1","1/1"] and e["lastIndices"] == []
    e, _, _, _ = calculate([[2,1],[1,2],[1,1]], [.5,.5], ["max","max"])
    assert e["ranks"] == [1,1,3] and e["status"] == "shared-lead"
    e, _, _, _ = calculate([[2,1],[1,2]], [.5,.5], ["max","max"])
    assert e["ranks"] == [1,1] and e["status"] == "no-discrimination"
    e, _, _, _ = calculate([[1], [1.0000000000000002]], [1], ["max"])
    assert e["ranks"] == [2,1]


@pytest.mark.parametrize("w", [[0], [-1], [2], [float("nan")], [True]])
def test_invalid_weights(w):
    with pytest.raises(ValueError):
        calculate([[1],[2]], w, ["max"])


def request():
    return deepcopy(ARAS_REQUEST_EXAMPLES["basic_numeric_matrix"]["value"])


def execute(req):
    result = execute_aras(GenericModelExecutionRequest.model_validate(req))
    assert isinstance(result, dict) and result["success"], result
    return result["data"]


def report(req, data):
    return analyze_issue({"rounds": [{"phase": 0, "execution": {"attemptId": "a", "input": req,
        "result": {"standardResult": data, "rawOutput": data["rawOutput"]}}}]})


def test_analysis_evidence_and_historical_fallback():
    req = request()
    data = execute(req)
    analysis = report(req, data)
    assert analysis["facts"]["available"] and len(analysis["facts"]["keyFindings"]) == 3
    assert len(analysis["visualizations"]) == 1
    chart = analysis["visualizations"][0]
    assert chart["stacked"] and chart["data"]["categories"][-1] == "Observed ideal"
    u = data["rawOutput"]["arasUtilities"]
    assert sum(s["values"][-1] for s in chart["data"]["series"]) == pytest.approx(u["idealTotal"])
    assert "**" in analysis["interpretation"]
    assert all("**" not in card["text"] for card in analysis["facts"]["keyFindings"])
    data["rawOutput"]["arasRanking"]["exactScores"][0] = "1/3"
    assert not report(req, data)["facts"]["available"]
    del data["rawOutput"]["arasRanking"]
    assert not report(req, data)["visualizations"]


def test_v2_objective_and_expert():
    req = request()
    req["context"]["issue"]["inputContractVersion"] = 2
    for c in req["context"]["criteria"]:
        c["evaluationMode"] = "expert"
    c = req["context"]["criteria"][0]
    c["evaluationMode"] = "objective"
    ids = [a["id"] for a in req["context"]["alternatives"]]
    c["objectiveValues"] = dict(zip(ids, [8,7,9]))
    for evaluation in req["evaluations"]:
        for row in evaluation["payload"].values():
            del row[c["id"]]
    assert execute(req)["collectiveEvaluations"][ids[0]][c["id"]] == 8
    for c in req["context"]["criteria"]:
        c["evaluationMode"] = "objective"
        c["objectiveValues"] = dict(zip(ids, [8,7,9]))
    req["evaluations"] = []
    assert execute(req)["rawOutput"]["arasRanking"]["version"] == 1


def test_weight_samples_exact_and_undefined():
    e, _, scores, _ = calculate([[8,5],[6,4],[4,6]], [.6,.4], ["max","min"])
    result = weight_samples({"evidence": e, "criterionId": "c0"})
    assert len(result["samples"]) == 101 and result["samples"][60]["scores"] == scores
    for i in (0, 25, 100):
        expected = oracle([[8,5],[6,4],[4,6]], [F(i,100),1-F(i,100)], ["max","min"])
        assert result["samples"][i]["scores"] == pytest.approx(list(map(float, expected)))
    e, _, _, _ = calculate([[1,0],[2,1]], [1,0], ["max","min"])
    samples = weight_samples({"evidence": e, "criterionId": "c1"})["samples"]
    assert samples[0]["status"] == "valid" and all(s["status"] == "undefined" for s in samples[1:])
    broken = deepcopy(e)
    broken["exactScores"][0] = "1/3"
    with pytest.raises(ValueError, match="does not match"):
        weight_samples({"evidence": broken, "criterionId": "c1"})
    with pytest.raises(ValueError, match="redistribution"):
        weight_samples({"evidence": e, "criterionId": "c0"})


def test_published_table_with_observed_ideal_and_external_reference_difference():
    # Table 1, Zavadskas and Turskis (2010). The paper supplies an external ideal.
    x = [[7.6,46,18,390,.1,11], [5.5,32,21,360,.05,11], [5.3,32,21,290,.05,11],
         [5.7,37,19,270,.05,9], [4.2,38,19,240,.1,8], [4.4,38,19,260,.1,8],
         [3.9,42,16,270,.1,5], [7.9,44,20,400,.05,6], [8.1,44,20,380,.05,6],
         [4.5,46,18,320,.1,7], [5.7,48,20,320,.05,11], [5.2,48,20,310,.05,11],
         [7.1,49,19,280,.1,12], [6.9,50,16,250,.05,10]]
    weights = [.21,.16,.26,.17,.12,.08]
    directions = ["max"] * 4 + ["min"] * 2
    e, _, _, _ = calculate(x, weights, directions)
    assert list(map(F, e["exactScores"])) == oracle(x, weights, directions)
    # With the paper's external ideal, the printed input and published rank
    # differ for rooms 8 and 9. Table 2's 0.0825 is consistent with 390.
    def external(rows):
        ideal = [15,50,24.5,400,.05,5]
        cols = []
        for j, weight in enumerate(weights):
            values = [F(str(row[j])) for row in [ideal] + rows]
            if directions[j] == "min":
                values = [1 / v for v in values]
            cols.append([v * F(str(weight)) / sum(values) for v in values])
        sums = [sum(row) for row in zip(*cols)]
        return [v / sums[0] for v in sums[1:]]
    printed = external(x)
    assert float(printed[7]) == pytest.approx(.776220518)
    assert float(printed[8]) == pytest.approx(.773368944)
    x[7][3] = 390
    alternative = external(x)
    assert float(alternative[7]) == pytest.approx(.772684874)
    assert float(alternative[8]) == pytest.approx(.773422659)


def test_equal_utility_analysis_does_not_name_a_preferred_option():
    req = request()
    criteria = req["context"]["criteria"]
    criteria.pop()
    for c in criteria:
        c["type"] = "benefit"
    req["modelParameters"]["weights"] = {c["id"]: .5 for c in criteria}
    ids = [a["id"] for a in req["context"]["alternatives"]]
    for evaluation in req["evaluations"]:
        evaluation["payload"] = {aid: {c["id"]: value for c, value in zip(criteria, row)}
            for aid, row in zip(ids, [[2,1],[1,2],[1.5,1.5]])}
    data = execute(req)
    analysis = report(req, data)
    assert analysis["facts"]["status"] == "no-discrimination"
    assert len(analysis["facts"]["keyFindings"]) == 3
    assert analysis["visualizations"]
    assert "No preferred option" in analysis["interpretation"]
