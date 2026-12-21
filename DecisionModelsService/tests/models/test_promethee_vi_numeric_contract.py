from copy import deepcopy
from decimal import Decimal, localcontext
from fractions import Fraction as F
from itertools import permutations
import math

import numpy as np
import pytest
from pyDecision.algorithm import promethee_vi

from models.promethee_vi.analysis import analyze_issue
from models.promethee_vi.examples import PROMETHEE_VI_REQUEST_EXAMPLES
from models.promethee_vi.executor import execute_promethee_vi
from models.promethee_vi.numeric_contract import (
    midpoint_weights, numeric_promethee, normalized_at, preference,
)
from schemas.model_requests import GenericModelExecutionRequest


def calculate(x, lo, hi, count=100, functions=None, q=None, p=None, s=None, ids=None, cols=None):
    m = len(lo)
    return numeric_promethee(x, q or [0]*m, p or [1]*m, s or [1]*m,
        functions or ["t1"]*m, lo, hi, count, ids or [f"a{i}" for i in range(len(x))],
        cols or [f"c{j}" for j in range(m)])


def oracle(x, weights):
    # Usual preference, independently counted from the original observations.
    n, m = len(x), len(weights)
    return [sum(F(str(weights[j])) * F(sum((x[a][j]>x[b][j])-(x[a][j]<x[b][j])
            for b in range(n)), n-1) for j in range(m)) / sum(map(lambda w: F(str(w)), weights))
            for a in range(n)]


def test_fixture_and_all_permutations():
    x = [[8,2,6],[6,9,7],[4,6,9],[7,4,7]]
    lo, hi = [.35,.15,.1], [.45,.7,.5]
    expected_flows = [[1,-1,-1],[-1/3,1,0],[-1,1/3,1],[1/3,-1/3,0]]
    expected = [-.24523559986776378,.23973949587582932,.00154655815807364,.00394954583386090]
    for rp in permutations(range(4)):
        for cp in permutations(range(3)):
            e,f = calculate([[x[i][j] for j in cp] for i in rp], [lo[j] for j in cp], [hi[j] for j in cp],
                ids=[f"a{i}" for i in rp], cols=[f"c{j}" for j in cp])
            assert e["scores"] == pytest.approx([expected[i] for i in rp], abs=2e-15)
            for k,i in enumerate(rp):
                assert f["criterionFlows"][k] == pytest.approx([expected_flows[i][j] for j in cp])
    e,f = calculate(x,lo,hi)
    assert f["pathSamples"][0]["ranks"].index(1) == 0
    assert f["pathSamples"][-1]["ranks"].index(1) == 1
    assert list(map(float,oracle(x,lo))) == pytest.approx(f["pathSamples"][0]["scores"])
    assert list(map(float,oracle(x,hi))) == pytest.approx(f["pathSamples"][-1]["scores"])
    assert abs(sum(e["scores"])) < 1e-14


def test_fixed_weights_provider_bug_and_nonrobust_endpoints(monkeypatch):
    x = [[1,0],[0,1]]
    e,f = calculate(x,[2,1],[2,1])
    assert e["scores"] == pytest.approx([1/3,-1/3])
    assert all(s["scores"] == pytest.approx(e["scores"]) for s in f["pathSamples"])
    # The provider samples [2+t,1+t] even for fixed bounds. Its endpoints
    # remain correct while its favorable result differs.
    monkeypatch.setattr("os.urandom", lambda n: b"\xff"*n)
    minus, favorable, plus = promethee_vi(np.array(x,dtype=float), np.array([2,1]), np.array([2,1]),
        Q=[0,0], S=[1,1], P=[1,1], F=["t1","t1"], iterations=2, verbose=False)
    assert minus[0,1] == pytest.approx(1/3)
    assert plus[0,1] == pytest.approx(1/3)
    assert favorable[0,1] == pytest.approx(1/5)
    assert float(oracle(x,[4,1])[0]) == pytest.approx(.6)
    assert float(oracle(x,[1,5])[0]) == pytest.approx(-2/3)
    _,f = calculate(x,[1,1],[4,5])
    assert f["pathSamples"][0]["scores"][0] == 0
    assert f["pathSamples"][-1]["scores"][0] == pytest.approx(-1/9)


@pytest.mark.parametrize("r", [1e-6,1e-3,.1,1,100])
@pytest.mark.parametrize("n", [10000,10001])
def test_large_midpoint_matches_independent_decimal(r,n):
    with localcontext() as ctx:
        ctx.prec = 45
        d = Decimal(str(r))
        alpha = sum((1/(1+d*(Decimal(i)+Decimal(".5"))/n) for i in range(n)),Decimal(0))/n
    weights = midpoint_weights([F(1),F(0)],[F(1),F(str(r))],n)
    assert weights == pytest.approx([float(alpha),1-float(alpha)], abs=2e-14)
    assert min(weights) >= 0 and sum(weights) == pytest.approx(1)


def test_extreme_ratios_and_zero_mass():
    assert midpoint_weights([F(1),F(0)],[F(1),F(1,10)],10**308) == pytest.approx(
        [math.log1p(.1)/.1, 1-math.log1p(.1)/.1], abs=1e-14)
    for lo,hi in (([0,0],[1,2]),([1e-300,0],[1e-300,1e300]),([1e300,0],[1e300,1e-300])):
        e,f = calculate([[1,0],[0,1]],lo,hi,10001)
        assert all(0 <= w <= 1 for w in e["referenceWeights"])
        assert sum(e["referenceWeights"]) == pytest.approx(1)
        assert all(abs(v) <= 1 for v in e["scores"])
    e,f = calculate([[1,0],[0,1]],[0,0],[1,2])
    assert f["pathSamples"][0]["scores"] is None
    assert f["pathSamples"][0]["ranks"] is None
    assert e["scores"] == pytest.approx([-1/3,1/3])
    with pytest.raises(ValueError):
        calculate([[1,0],[0,1]],[0,0],[0,0])


@pytest.mark.parametrize("fn,q,p,s,expected", [
    ("t1",0,0,0,[0,1,1,1]), ("t2",1,0,0,[0,0,1,1]),
    ("t3",0,2,0,[0,.5,1,1]), ("t3",0,0,0,[0,1,1,1]),
    ("t4",1,2,0,[0,0,.5,1]), ("t4",1,1,0,[0,0,1,1]),
    ("t5",1,3,0,[0,0,.5,1]), ("t5",1,1,0,[0,0,1,1]),
    ("t6",0,0,2,[0,1-math.exp(-.125),1-math.exp(-.5),1-math.exp(-1.125)]),
    ("t7",0,0,4,[0,.5,math.sqrt(.5),math.sqrt(.75)]), ("t7",0,0,0,[0,1,1,1]),
])
def test_preference_boundaries(fn,q,p,s,expected):
    ds = [-1,1,2,3] if fn not in ("t4","t5","t6","t7") else [-1,1,2,3]
    assert [float(preference(F(d),fn,F(q),F(p),F(s))) for d in ds] == pytest.approx(expected)


def test_ties_and_invalid_inputs():
    e,_ = calculate([[1,1],[1,1],[1,1]],[1,1],[2,2])
    assert e["ranks"] == [1,1,1] and e["status"] == "no-discrimination"
    e,_ = calculate([[1,0],[1,0],[0,1]],[2,1],[2,1])
    assert e["ranks"] == [1,1,3]
    for lo,hi in (([-1,0],[1,1]),([2,0],[1,1]),([0,0],[float("inf"),1])):
        with pytest.raises(ValueError): calculate([[1,0],[0,1]],lo,hi)
    for kwargs in ({"count":0},{"count":1.5},{"functions":["t6","t1"],"s":[0,1]},
                   {"functions":["t5","t1"],"q":[2,0],"p":[1,1]}):
        with pytest.raises(ValueError): calculate([[1,0],[0,1]],[1,1],[1,1],**kwargs)


def test_execution_analysis_and_historical_evidence():
    req=deepcopy(PROMETHEE_VI_REQUEST_EXAMPLES["basic_numeric_matrix"]["value"])
    result=execute_promethee_vi(GenericModelExecutionRequest.model_validate(req))
    assert result["success"]
    raw=result["data"]["rawOutput"]
    assert raw["favorable_ranking"] and raw["minus_ranking"] and raw["plus_ranking"]
    def report():
        return analyze_issue({"rounds":[{"phase":0,"execution":{"attemptId":"attempt","input":req,
            "result":{"standardResult":result["data"],"rawOutput":raw}}}]})
    a=report()
    assert a["facts"]["available"] and len(a["facts"]["keyFindings"]) == 3
    assert len(a["visualizations"]) == 2
    raw["prometheeViFlows"]["criterionFlows"][0][0] += .1
    assert not report()["facts"]["available"]
    del raw["prometheeViRanking"]
    assert report()["visualizations"] == []
