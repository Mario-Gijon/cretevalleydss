"""Native synthetic fixtures and independent checks for private weight saves."""
from fractions import Fraction as F
import json
from pathlib import Path
import sys

import pytest

from models.aras.input import aras_input
from models.aras.executor import execute_aras
from models.aras.run import calculate_evidence as aras_evidence
from models.aras.numeric_contract import ArasDomainError
from models.marcos.input import marcos_input
from models.marcos.executor import execute_marcos
from models.marcos.run import calculate_evidence as marcos_evidence
from models.marcos.numeric_contract import MarcosDomainError
from models.shared_alternative_matrix import normalize_collective_evaluations_by_ids
from models.shared_numeric_values import collective_exact
from registry.experimental_lab import validate_experimental_lab_capability
from schemas.model_requests import GenericModelExecutionRequest

FIXTURE = Path(__file__).resolve().parents[3] / "Backend/tests/issues/privateWeights/fixtures/native.json"
VECTORS = [[.6, .4], [.8, .2], [1, 0], [0, 1], [.333, .667]]


def request(version, weights):
    ids, cols = ["A", "B", "C"], ["x", "y"]
    matrix = [[8, 5], [6, 4], [4, 6]]
    domain = {"typeKey": "numericContinuous", "definition": {"min": 0, "max": 10}}
    criteria = [{"id": c, "name": c, "type": t, "expressionDomain": domain}
                for c, t in zip(cols, ["benefit", "cost"])]
    if version == 2:
        criteria[0].update(evaluationMode="objective", objectiveValues={a: r[0] for a, r in zip(ids, matrix)})
        criteria[1]["evaluationMode"] = "expert"
    evaluations = []
    for k, offset in enumerate([-1, 1]):
        payload = {a: {c: row[j] + offset for j, c in enumerate(cols) if version == 1 or j == 1}
                   for a, row in zip(ids, matrix)}
        evaluations.append({"expert": {"id": f"e{k}", "name": f"Expert {k}"}, "payload": payload})
    return {"context": {"issue": {"id": "0" * 24, **({"inputContractVersion": 2} if version == 2 else {})},
                        "structure": {"key": "alternativeCriteriaMatrix", "stage": "alternativeEvaluation"},
                        "alternatives": [{"id": a, "name": a} for a in ids], "criteria": criteria},
            "modelParameters": {"weights": dict(zip(cols, weights))}, "evaluations": evaluations}


def native(model, version, weights):
    source = (aras_input if model == "aras" else marcos_input)(
        GenericModelExecutionRequest.model_validate(request(version, weights)))
    ids = source["alternative_ids"]
    return result(model, collective_exact(source["matrices"]), source["weights"], source["criterion_directions"],
                  ids, source["criterion_ids"])


def result(model, matrix, weights, directions, ids, cols):
    raw = (aras_evidence if model == "aras" else marcos_evidence)(matrix, weights, directions, ids, cols)
    e = raw[model + "Ranking"]
    return {"rawOutput": raw, "plotsGraphic": {}, "consensusMeasure": None,
            "collectiveEvaluations": normalize_collective_evaluations_by_ids(
                collective_matrix=raw["collective_matrix"], alternative_ids=ids, criterion_ids=cols),
            "rankedAlternatives": [{"alternativeId": ids[i], "name": ids[i], "rank": e["ranks"][i],
                                    "score": raw["collective_scores"][i]} for i in raw["collective_ranking"]]}


def oracle(model, weights):
    x = [[F(8), F(5)], [F(6), F(4)], [F(4), F(6)]]
    w = list(map(lambda v: F(str(v)), weights))
    best = [max(r[0] for r in x), min(r[1] for r in x)]
    worst = [min(r[0] for r in x), max(r[1] for r in x)]
    active = [j for j in range(2) if w[j]]
    if model == "aras":
        columns = [[best[j]] + [r[j] for r in x] for j in active]
        columns = [[1 / v for v in col] if j == 1 else col for j, col in zip(active, columns)]
        totals = [sum(w[j] * col[i] / sum(col) for j, col in zip(active, columns)) for i in range(4)]
        return [v / totals[0] for v in totals[1:]]
    def total(row):
        return sum(w[j] * (row[j] / best[j] if j == 0 else best[j] / row[j]) for j in active)
    a, b = sum(w), total(worst)
    scores = []
    for row in x:
        s = total(row)
        kp, km = s / a, s / b
        fp, fm = km / (kp + km), kp / (kp + km)
        scores.append((kp + km) / (1 + (1 - fp) / fp + (1 - fm) / fm))
    return scores


def fixture():
    return {model: {",".join(map(str, w)): native(model, 1, w) for w in
                    (VECTORS + ([[.333, .666]] if model == "marcos" else []))}
            for model in ["aras", "marcos"]}


def edge_fixture():
    cases = {
        "inactiveCost": ([[8, 0], [4, -1], [6, 2]], [1, 0], ["max", "min"]),
        "flatUndefined": ([[0, -1], [0, -1]], [.5, .5], ["max", "min"]),
        "zeroAnti": ([[1, 0], [0, 1]], [.5, .5], ["max", "max"]),
    }
    return {model: {key: result(model, matrix, weights, directions,
                               [chr(65+i) for i in range(len(matrix))], ["x", "y"])
                    for key, (matrix, weights, directions) in cases.items()}
            for model in ["aras", "marcos"]}


@pytest.mark.parametrize("model", ["aras", "marcos"])
@pytest.mark.parametrize("weights", VECTORS)
def test_native_matches_independent_equations_and_v2_input(model, weights):
    a, b = native(model, 1, weights), native(model, 2, weights)
    assert a == b
    expected = oracle(model, weights)
    e = a["rawOutput"][model + "Ranking"]
    assert list(map(F, e["exactScores"])) == expected
    assert e["ranks"] == [1 + sum(s > v for s in expected) for v in expected]


@pytest.mark.parametrize("model,execute", [("aras", execute_aras), ("marcos", execute_marcos)])
@pytest.mark.parametrize("version", [1, 2])
def test_native_execution_envelope_contains_the_checked_evidence(model, execute, version):
    response = execute(GenericModelExecutionRequest.model_validate(request(version, [.8, .2])))
    assert response["success"]
    actual, expected = response["data"], native(model, version, [.8, .2])
    assert actual["rankedAlternatives"] == expected["rankedAlternatives"]
    assert actual["collectiveEvaluations"] == expected["collectiveEvaluations"]
    assert all(actual["rawOutput"][key] == value for key, value in expected["rawOutput"].items())


@pytest.mark.parametrize("model", ["aras", "marcos"])
def test_capability_is_bound_to_model(model):
    cap = {"version": 1, "contract": model + "NumericWeightsV1"}
    kwargs = dict(model_kind="issue", structure_key="alternativeCriteriaMatrix", uses_weights=True)
    validate_experimental_lab_capability(cap, model_key=model, **kwargs)
    with pytest.raises(ValueError):
        validate_experimental_lab_capability(cap, model_key="edas", **kwargs)


def test_checked_in_fixture_matches_native():
    assert json.loads(FIXTURE.read_text()) == fixture()
    assert json.loads(FIXTURE.with_name("edges.json").read_text()) == edge_fixture()


@pytest.mark.parametrize("model,error", [("aras", ArasDomainError), ("marcos", MarcosDomainError)])
def test_invalid_cost_only_fails_when_it_participates(model, error):
    with pytest.raises(error):
        result(model, [[8, 0], [4, -1], [6, 2]], [.8, .2], ["max", "min"], ["A", "B", "C"], ["x", "y"])
    valid = edge_fixture()[model]["inactiveCost"]["rawOutput"]
    assert valid[model + "Utilities"]["criterionStates"] == ["active", "inactive"]


if __name__ == "__main__" and sys.argv[1:] == ["--generate"]:
    FIXTURE.parent.mkdir(parents=True, exist_ok=True)
    FIXTURE.write_text(json.dumps(fixture(), separators=(",", ":"), ensure_ascii=False) + "\n")
    FIXTURE.with_name("edges.json").write_text(json.dumps(edge_fixture(), separators=(",", ":"), ensure_ascii=False) + "\n")
