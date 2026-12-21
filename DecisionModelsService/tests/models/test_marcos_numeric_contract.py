from copy import deepcopy
from fractions import Fraction as F
from itertools import permutations

import numpy as np
import pytest
from pyDecision.algorithm import marcos_method

from models.marcos.analysis import analyze_issue
from models.marcos.examples import MARCOS_REQUEST_EXAMPLES
from models.marcos.executor import execute_marcos
from models.marcos.numeric_contract import MarcosDomainError, numeric_marcos
from models.marcos.run import run_marcos
from models.marcos.sensitivity import weight_samples
from schemas.model_requests import GenericModelExecutionRequest


def calculate(x, w, directions, ids=None, cols=None):
    return numeric_marcos(x, w, directions, ids or [f"a{i}" for i in range(len(x))],
                          cols or [f"c{j}" for j in range(len(w))])


def oracle(x, weights, directions):
    # Apply the published equations directly. No implementation helpers.
    x = [[F(str(v)) for v in row] for row in x]
    w = [F(str(v)) for v in weights]
    active = [j for j in range(len(w)) if w[j] and len({r[j] for r in x}) > 1]
    if not active:
        return [F(2, 3)] * len(x)
    best = [max(r[j] for r in x) if directions[j] == "max" else min(r[j] for r in x) for j in active]
    worst = [min(r[j] for r in x) if directions[j] == "max" else max(r[j] for r in x) for j in active]
    def total(row):
        return sum(w[j] * (row[j] / best[k] if directions[j] == "max" else best[k] / row[j])
                   for k, j in enumerate(active))
    a = sum(w[j] for j in active)
    b = sum(w[j] * (worst[k] / best[k] if directions[j] == "max" else best[k] / worst[k])
            for k, j in enumerate(active))
    scores = []
    for row in x:
        s = total(row)
        if not b:
            scores.append(s / a)
            continue
        if not s:
            scores.append(F(0))
            continue
        kp, km = s / a, s / b
        fp, fm = km / (kp + km), kp / (kp + km)
        scores.append((kp + km) / (1 + (1-fp)/fp + (1-fm)/fm))
    return scores


def test_primary_paper_and_published_row():
    # Stević/Brković Table 5, A1, reconstructed from Tables 2–4.
    best = list(map(F, ["25.8", ".001", "9", "9", "9"]))
    worst = list(map(F, ["35.7", ".1", "5", "5", "3"]))
    row = list(map(F, ["33.9", ".001", "7", "9", "7"]))
    w = list(map(F, [".434", ".255", ".128", ".096", ".087"]))
    def total(values):
        return sum(w[j] * (best[j]/v if j < 2 else v/best[j]) for j,v in enumerate(values))
    s, b, a = total(row), total(worst), sum(w)
    kp, km = s/a, s/b
    fp, fm = km/(kp+km), kp/(kp+km)
    utility = (kp+km)/(1+(1-fp)/fp+(1-fm)/fm)
    assert float(s) == pytest.approx(.8485231072, abs=1e-10)
    assert float(b) == pytest.approx(.4696415033, abs=1e-10)
    assert float(km) == pytest.approx(1.8067464252, abs=1e-10)
    assert float(fm) == pytest.approx(.320, abs=.0005)
    assert float(fp) == pytest.approx(.680, abs=.0005)
    assert float(utility) == pytest.approx(.7377951413, abs=1e-10)
    assert round(float(utility), 3) == .738
    # The paper's .001 replacement is not performed by the DSS engine.
    with pytest.raises(MarcosDomainError):
        calculate([[1, 0], [2, .1]], [.5,.5], ["max","min"])


def test_root_oracle_demo_and_provider():
    x, w, d = [[8,5],[6,4],[4,6]], [.6,.4], ["max","min"]
    e, u, scores, order = calculate(x,w,d)
    assert e["exactScores"] == ["6486/8495","2397/3398","799/1699"]
    assert u["exactIdealTotal"] == "1/1" and u["exactAntiIdealTotal"] == "17/30"
    assert scores == pytest.approx(marcos_method(np.array(x, dtype=float), w, d, graph=False, verbose=False))
    demo = [[8,5,6],[6,4,9],[4,6,9],[7,8,7]]
    _, _, scores, order = calculate(demo,[.45,.35,.2],["max","min","max"])
    assert order == [1,0,3,2]
    assert [scores[i] for i in order] == pytest.approx([.7486246944,.7282396088,.6109667889,.5553178484], abs=1e-10)


@pytest.mark.parametrize("x,expected", [
    ([[1,0],[0,1]], ["1/2","1/2"]),
    ([[2,0],[0,2],[2,2]], ["1/2","1/2","1/1"]),
    ([[0,0],[1,1]], ["0/1","1/1"]),
])
def test_zero_anti_ideal_extension(x, expected):
    e,u,_,_ = calculate(x,[.5,.5],["max","max"])
    assert e["exactScores"] == expected
    assert u["exactAntiIdealTotal"] == "0/1"
    assert u["exactKMinus"] == [None] * len(x)
    assert u["exactFMinus"] == u["exactFPlus"] == [None] * len(x)
    assert u["utilityModes"] == ["continuous-extension"] * len(x)


def test_permutations_and_effective_weights():
    x = [[8,5,6],[6,4,9],[4,6,9]]
    weights, directions = [F(45,100),F(35,100),F(20,100)], ["max","min","max"]
    ids, cols = ["a","b","c"], ["x","y","z"]
    count = 0
    # Four independently checked weight variants, including a zero weight.
    for w in (weights, [F(1,2),F(1,2),F(0)], [F(1,5),F(3,5),F(1,5)], [F(1,4)]*3):
        expected = oracle(x,w,directions)
        for rp in permutations(range(3)):
            for cp in permutations(range(3)):
                e,u,_,order = calculate([[x[i][j] for j in cp] for i in rp], [w[j] for j in cp],
                    [directions[j] for j in cp], [ids[i] for i in rp], [cols[j] for j in cp])
                assert list(map(F, e["exactScores"])) == [expected[i] for i in rp]
                assert [e["alternativeIds"][i] for i in order] == sorted(ids, key=lambda a: (-expected[ids.index(a)],a))
                assert e["ranks"] == [1 + sum(v > expected[i] for v in expected) for i in rp]
                count += 1
    assert count == 144
    e,u,_,_ = calculate([[1,5,0],[2,5,-2]],[.4,.3,0],["max","min","min"])
    assert u["criterionStates"] == ["active","constant","inactive"]
    assert u["exactIdealTotal"] == "2/5" and e["weights"] == [.4,.3,0]


@pytest.mark.parametrize("x,d", [([[0],[2]],["min"]),([[-1],[2]],["min"]),
    ([[-1],[2]],["max"]),([[-2],[-1]],["max"])])
def test_invalid_informative_domains(x,d):
    with pytest.raises(MarcosDomainError):
        calculate(x,[1],d)


def test_flat_ties_and_extremes():
    e,u,_,_ = calculate([[3,4],[3,4]],[.6,.4],["max","min"])
    assert e["exactScores"] == ["2/3"]*2 and u["scaleDefined"]
    assert u["exactFMinus"] == u["exactFPlus"] == ["1/2"]*2
    e,u,_,_ = calculate([[0,-1],[0,-1]],[.5,.5],["max","min"])
    assert e["exactScores"] == ["2/3"]*2 and not u["scaleDefined"]
    assert u["exactKPlus"] is None and e["leaderIds"] == e["lastIds"] == []
    e,u,_,_ = calculate([[1e-250,1e250],[1e250,1e-250]],[.5,.5],["max","min"])
    assert e["ranks"] == [2,1] and u["scaleDefined"]
    e,_,_,_ = calculate([[2,1],[1,2],[0,0]],[.5,.5],["max","max"])
    assert e["ranks"] == [1,1,3] and e["status"] == "shared-lead"


def request():
    return deepcopy(MARCOS_REQUEST_EXAMPLES["basic_numeric_matrix"]["value"])


def execute(req):
    result = execute_marcos(GenericModelExecutionRequest.model_validate(req))
    assert isinstance(result, dict) and result["success"], result
    return result["data"]


def report(req, result):
    return analyze_issue({"rounds": [{"phase": 0, "execution": {"attemptId": "attempt", "input": req,
        "result": {"standardResult": result, "rawOutput": result["rawOutput"]}}}]})


def test_analysis_literal_names_and_historical_fallback():
    req = request()
    req["context"]["alternatives"][1]["name"] = "Estación Norte"
    req["context"]["criteria"][0]["name"] = "Reliability"
    result = execute(req)
    analysis = report(req,result)
    cards = analysis["facts"]["keyFindings"]
    assert len(cards) == 3 and all("**" not in c["text"] for c in cards)
    assert "Estación Norte" in cards[0]["text"] and "Reliability" in cards[0]["text"]
    assert "**" in analysis["interpretation"]
    chart = analysis["visualizations"][0]
    assert chart["stacked"] and chart["data"]["categories"][-2:] == ["Observed ideal","Observed anti-ideal"]
    u = result["rawOutput"]["marcosUtilities"]
    assert sum(s["values"][-2] for s in chart["data"]["series"]) == pytest.approx(u["idealTotal"])
    assert sum(s["values"][-1] for s in chart["data"]["series"]) == pytest.approx(u["antiIdealTotal"])
    result["rawOutput"]["marcosRanking"]["exactScores"][0] = "1/1"
    assert not report(req,result)["facts"]["available"]
    del result["rawOutput"]["marcosRanking"]
    assert report(req,result)["visualizations"] == []


def test_sensitivity_recalculates_both_references_and_leaves_invalid_gaps():
    e,_,scores,_ = calculate([[1,0],[2,1]],[1,0],["max","min"])
    samples = weight_samples({"evidence":e,"criterionId":"c1"})["samples"]
    assert samples[0]["scores"] == scores
    assert all(s["status"] == "undefined" and s["scores"] is None for s in samples[1:])
    e,_,scores,_ = calculate([[8,5],[6,4],[4,6]],[.6,.4],["max","min"])
    samples = weight_samples({"evidence":e,"criterionId":"c0"})["samples"]
    assert samples[60]["scores"] == scores
    assert samples[25]["scores"] == pytest.approx(list(map(float,oracle([[8,5],[6,4],[4,6]],
        [F(1,4),F(3,4)],["max","min"]))))
    # The only positive weight can be decreased using equal redistribution.
    e,_,_,_ = calculate([[1,2],[2,1]],[1,0],["max","max"])
    assert weight_samples({"evidence":e,"criterionId":"c0"})["samples"][50]["scores"] == pytest.approx(
        list(map(float,oracle([[1,2],[2,1]],[F(1,2),F(1,2)],["max","max"]))))
    e["exactScores"][0] = "1/1"
    with pytest.raises(ValueError, match="does not match"):
        weight_samples({"evidence":e,"criterionId":"c0"})


def test_extreme_expert_values_keep_scores_and_omit_unsafe_projection():
    result = run_marcos({"a": [[1e-250], [1e250]], "b": [[2e-250], [1e250]]},
                        [1], ["max"], ["A", "B"], ["x"])
    assert result["collective_ranking"] == [1, 0]
    assert result["plots_graphic"] == {"reason": "projection_unavailable"}
