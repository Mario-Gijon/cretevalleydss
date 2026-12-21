from copy import deepcopy
from decimal import Decimal as D, localcontext
from fractions import Fraction
from itertools import permutations
import json
import math

import numpy as np
import pytest
from pyDecision.algorithm import waspas_method

from models.waspas.analysis import analyze_issue
from models.waspas.examples import WASPAS_REQUEST_EXAMPLES
from models.waspas.executor import execute_waspas
from models.waspas.numeric_contract import evaluate, prepare, rank_scores
from models.waspas.sensitivity import weight_samples
from schemas.model_requests import GenericModelExecutionRequest


def oracle(matrix, weights, directions, lam, range_normalized=True):
    # Independent column-wise Decimal implementation, with no production helpers.
    with localcontext() as ctx:
        ctx.prec = 75
        x = [[D(str(v)) for v in row] for row in matrix]
        w, l = [D(str(v)) for v in weights], D(str(lam))
        columns = []
        for j, weight in enumerate(w):
            col = [row[j] for row in x]
            if not weight or min(col) == max(col):
                continue
            if range_normalized:
                norm = [1 + (v-min(col) if directions[j] == "max" else max(col)-v) / (max(col)-min(col)) for v in col]
            else:
                norm = [v/max(col) if directions[j] == "max" else min(col)/v for v in col]
            columns.append((norm, weight))
        if not columns:
            return [D(1)] * len(x), [D(1)] * len(x), [D(1)] * len(x)
        sums = [sum(col[i]*w for col, w in columns) for i in range(len(x))]
        products = [math_product([col[i] ** w for col, w in columns]) for i in range(len(x))]
        return sums, products, [l*a+(1-l)*g for a,g in zip(sums, products)]


def math_product(values):
    result = D(1)
    for v in values:
        result *= v
    return result


def calculate(x, w, d, lam=.5, ids=None, cols=None):
    ids = ids or [chr(65+i) for i in range(len(x))]
    cols = cols or [f"c{j}" for j in range(len(w))]
    return evaluate(prepare(x, d, ids, cols), w, lam, ids, cols)


@pytest.mark.parametrize("x", [
    [[7,3,2],[6,6,9],[3,9,9],[2,1,1]],
    [[-6,0,-3],[-2,-7,0],[0,2,9],[3,-4,-1]],
    [[4,7,8],[6,7,3],[2,7,1]],
    [[1,2,3],[1,2,3]],
])
@pytest.mark.parametrize("lam", [0,.5,1])
def test_decimal_oracle_and_provider_regular(x, lam):
    w, d = [.45,.35,.2], ["max","min","max"]
    e,c,s,_ = calculate(x,w,d,lam)
    a,g,q = oracle(x,w,d,lam)
    assert c["wsm"] == pytest.approx(list(map(float,a)), abs=1e-14)
    assert c["wpm"] == pytest.approx(list(map(float,g)), abs=1e-14)
    assert s == pytest.approx(list(map(float,q)), abs=1e-14)
    if c["scaleDefined"]:
        keep = [j for j in range(len(w)) if len({r[j] for r in x}) > 1]
        provider = waspas_method(np.array(x, dtype=float)[:,keep], [d[j] for j in keep],
                                 np.array([w[j] for j in keep]), lam, graph=False)
        for actual, expected in zip(provider, (c["wsm"], c["wpm"], s)):
            assert actual == pytest.approx(expected, abs=1e-14)
    assert e["variant"] == "dss-range-1-to-2-v1"


def test_legacy_variant_changes_winner_from_classical():
    x = [[7,3,2],[6,6,9],[3,9,9],[2,1,1]]
    _,_,q,order = calculate(x,[.45,.35,.2],["max","min","max"])
    _,_,classic = oracle(x,[.45,.35,.2],["max","min","max"],.5,False)
    assert q == pytest.approx([1.71935381,1.68210310,1.26845852,1.31228031], abs=1e-8)
    assert list(map(float,classic)) == pytest.approx([.55751756,.57119109,.37414191,.43375103], abs=1e-8)
    assert order[0] == 0 and max(range(4),key=classic.__getitem__) == 1


def test_published_rounded_table_as_classical_reference():
    w = [.0627,.0508,.1114,.0874,.0625,.1183,.0784,.0984,.0530,.1417,.0798,.0557]
    x = [[.8486,.6364,.7982,.6707,1,.8534,.6622,.8618,.1432,.1585,1,.4531],
         [1,1,1,.7976,.7,.9005,.9324,.6788,1,.6500,.7270,.7346]]
    # Table 1 already contains normalized values. Equations 4–6 apply directly.
    with localcontext() as ctx:
        ctx.prec = 75
        for row, expected_g, expected_a in zip(x, [.5671749428,.81731523], [.66833654,.82882029]):
            vals, weights = [D(str(v)) for v in row], [D(str(v)) for v in w]
            a = sum(v*q for v,q in zip(vals,weights))
            g = math_product([v**q for v,q in zip(vals,weights)])
            assert float(g) == pytest.approx(expected_g, abs=1e-8)
            assert float(a) == pytest.approx(expected_a, abs=1e-8)
        # Published Table 2 gives a1 0.4912 and 0.6120. The printed
        # Table 1 does not reproduce those numbers; no correction is assumed.
        assert abs(float(sum(D(str(v))*D(str(q)) for v,q in zip(x[0],w))) - .6120) > .05


def test_demo_all_row_column_permutations_and_balance():
    x, w, d = [[6,2,3],[8,7,5],[2,9,9],[5,5,9]], [.45,.35,.2], ["max","min","max"]
    ids, cols = list("ABCD"), list("xyz")
    expected = {l: list(map(float,oracle(x,w,d,l)[2])) for l in (0,.5,1)}
    assert expected[.5] == pytest.approx([1.6269779729,1.5983237338,1.1743491775,1.6199584725],abs=1e-10)
    assert max(range(4),key=expected[0].__getitem__) == 3
    assert max(range(4),key=expected[1].__getitem__) == 0
    a,g,_ = oracle(x,w,d,.5)
    crossing = (g[3]-g[0])/((a[0]-g[0])-(a[3]-g[3]))
    assert float(crossing) == pytest.approx(.3048024071,abs=1e-10)
    count = 0
    for rp in permutations(range(4)):
        for cp in permutations(range(3)):
            for l in (0,.5,1):
                e,_,scores,order = calculate([[x[i][j] for j in cp] for i in rp], [w[j] for j in cp],
                    [d[j] for j in cp],l,[ids[i] for i in rp],[cols[j] for j in cp])
                assert scores == pytest.approx([expected[l][i] for i in rp], abs=1e-14)
                assert [e["alternativeIds"][i] for i in order] == [ids[i] for i in sorted(range(4),key=lambda i:-expected[l][i])]
                count += 1
    assert count == 432


def test_filtering_constants_zero_weights_and_neutral():
    e,c,s,_ = calculate([[2,7,1],[4,7,9]], [.4,.6,0], ["max","min","max"])
    assert c["retainedIndices"] == [0] and c["effectiveWeight"] == .4
    assert c["wsm"] == pytest.approx([.4,.8])
    assert c["wpm"] == pytest.approx([1,2**.4])
    assert s == pytest.approx([.7,(.8+2**.4)/2])
    e,c,s,_ = calculate([[7,1],[7,9]], [.6,0], ["max","min"])
    assert not c["scaleDefined"] and s == [1,1] and e["leaderIds"] == []
    e,c,s,_ = calculate([[3,5]], [.6,.4], ["max","min"])
    assert e["ranks"] == [1] and s == [1] and e["status"] == "no-discrimination"
    assert calculate([[3],[8]], [1], ["min"])[2] == [2,1]


def test_ties_tolerance_and_permutation():
    x = [[2,1],[1,2],[1,1]]
    for p in permutations(range(3)):
        e,_,_,order = calculate([x[i] for i in p],[.5,.5],["max","max"],ids=[list("ABC")[i] for i in p])
        assert [e["alternativeIds"][i] for i in order] == ["A","B","C"]
        assert [e["ranks"][p.index(i)] for i in range(3)] == [1,1,3]
    with localcontext() as ctx:
        ctx.prec = 60
        groups,_,ranks = rank_scores([D(1),D(1)-D("0.8e-28"),D(1)-D("1.6e-28")], list("ABC"))
    assert groups == [[0,1],[2]] and ranks == [1,1,3]
    assert calculate([[1,2],[2,1]],[.5,.5],["max","max"])[0]["status"] == "no-discrimination"


@pytest.mark.parametrize("bad", [float("nan"),float("inf"),float("-inf"),True])
def test_nonfinite_rejected(bad):
    with pytest.raises(ValueError):
        calculate([[1],[bad]],[1],["max"])
    with pytest.raises(ValueError):
        calculate([[1],[2]],[bad],["max"])
    with pytest.raises(ValueError):
        calculate([[1],[2]],[1],["max"],bad)


def test_weight_samples_recompute_components_and_validate_snapshot():
    x,w,d = [[6,2,3],[8,7,5],[2,9,9],[5,5,9]], [.45,.35,.2], ["max","min","max"]
    e,_,scores,_ = calculate(x,w,d)
    out = weight_samples({"evidence":e,"criterionId":"c0"})["samples"]
    assert len(out) == 101 and out[45]["scores"] == scores
    for k in (0,25,50,100):
        v = k/100
        adjusted = [v,(1-v)*.35/.55,(1-v)*.2/.55]
        assert out[k]["scores"] == pytest.approx(list(map(float,oracle(x,adjusted,d,.5)[2])),abs=1e-14)
    for field in ("scoreDecimals","ranks","variant","lambda"):
        bad = deepcopy(e)
        bad[field] = None
        with pytest.raises((ValueError,TypeError)):
            weight_samples({"evidence":bad,"criterionId":"c0"})
    with pytest.raises(ValueError):
        weight_samples({"evidence":e,"criterionId":"missing"})


def request():
    return deepcopy(WASPAS_REQUEST_EXAMPLES["basic_numeric_matrix"]["value"])


def execute(req):
    result = execute_waspas(GenericModelExecutionRequest.model_validate(req))
    assert isinstance(result,dict) and result["success"], getattr(result,"body",result)
    return result["data"]


def report(req, data):
    return analyze_issue({"rounds":[{"phase":0,"execution":{"attemptId":"attempt","input":req,
        "result":{"standardResult":data,"rawOutput":data["rawOutput"]}}}]})


def test_execution_preserves_expert_weights_and_persisted_analysis():
    req = request()
    req["evaluations"][0]["weight"], req["evaluations"][1]["weight"] = .75, .25
    original = deepcopy(req)
    result = execute(req)
    raw = result["rawOutput"]
    assert raw["expert_weights_used"] == [.75,.25]
    assert raw["collective_matrix"][0] == pytest.approx([7.75,6,7.25])
    analysis = report(req,result)
    assert analysis["facts"]["available"] and 0 < len(analysis["facts"]["keyFindings"]) <= 3
    assert {v["key"] for v in analysis["visualizations"]} == {"waspas-components","waspas-normalized-profile"}
    assert req == original
    snapshot = deepcopy(result)
    raw["waspasRanking"]["scoreDecimals"][0] = "0"
    assert not report(req,result)["facts"]["available"]
    del raw["waspasRanking"]
    assert not report(req,result)["visualizations"]
    assert snapshot["rawOutput"]["waspasRanking"]["version"] == 1


def test_endpoint_leader_change_is_reported_with_shared_groups():
    req = request()
    criteria, alts = req["context"]["criteria"], req["context"]["alternatives"]
    alts.append({"id":"alt-d","name":"D"})
    ids = [a["id"] for a in alts]
    for e in req["evaluations"]:
        e["payload"] = {aid: {c["id"]: v for c,v in zip(criteria,row)}
            for aid,row in zip(ids,[[6,2,3],[8,7,5],[2,9,9],[5,5,9]])}
    result = execute(req)
    analysis = report(req,result)
    cards = analysis["facts"]["keyFindings"]
    assert cards[0]["kind"] == "balance" and "D" in cards[0]["text"] and "Supplier A" in cards[0]["text"]
    assert "while the sum favors" in analysis["interpretation"]


def test_objective_and_expert_v2_and_invalid_inputs():
    req = request()
    req["context"]["issue"]["inputContractVersion"] = 2
    criteria = req["context"]["criteria"]
    ids = [a["id"] for a in req["context"]["alternatives"]]
    for c in criteria:
        c["evaluationMode"] = "expert"
    criteria[0]["evaluationMode"] = "objective"
    criteria[0]["objectiveValues"] = dict(zip(ids,[8,7,9]))
    for e in req["evaluations"]:
        for row in e["payload"].values():
            del row[criteria[0]["id"]]
    assert execute(req)["collectiveEvaluations"][ids[0]][criteria[0]["id"]] == 8
    for c in criteria:
        c["evaluationMode"] = "objective"
        c["objectiveValues"] = dict(zip(ids,[8,7,9]))
    req["evaluations"] = []
    assert execute(req)["rawOutput"]["waspasRanking"]["version"] == 1
    req = request()
    req["modelParameters"]["lambda"] = 1.1
    response = execute_waspas(GenericModelExecutionRequest.model_validate(req))
    assert not json.loads(response.body)["success"]
    req = request()
    req["evaluations"][0]["payload"][req["context"]["alternatives"][0]["id"]][criteria[0]["id"]] = float("nan")
    response = execute_waspas(GenericModelExecutionRequest.model_validate(req))
    assert not isinstance(response,dict) or not response["success"]
