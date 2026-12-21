"""Regenerate the frontend's in-memory VIKOR parity fixture from the native solver."""
import json
from pathlib import Path

from models.vikor.numeric_contract import numeric_vikor

CASES = [
    ("mixed", [[8, 7, 10], [6, 8, 6.5], [9, 4.5, 7.5]], [.325, .35, .325], ["max", "min", "max"]),
    ("crossing", [[1, 0], [0, 1], [.55, .55]], [.6, .4], ["max", "max"]),
    ("ties", [[0, 1], [0, 1], [1, 0], [.3, .6]], [.6, .4], ["max", "max"]),
    ("flat", [[0, 1], [1, 0], [.5, .5]], [.5, .5], ["max", "max"]),
    ("near", [[1, 0], [0, 1], [.5, .5]], [.50000000000001, .49999999999999], ["max", "max"]),
]


def outcome(matrix, weights, directions, v):
    result = numeric_vikor(matrix, weights, directions, v)
    def flow(key):
        return [value for _, value in sorted(result[key], key=lambda row: row[0])]
    ids = [chr(97 + i) for i in range(len(matrix))]
    ranking = result["vikorRanking"]
    return {"v": v, "s": flow("flow_s"), "r": flow("flow_r"), "q": flow("flow_q"),
            "ranks": ranking["ranks"], "order": result["collective_ranking"],
            "evidence": {"version": 1, "status": ranking["status"], "alternativeIds": ids,
                         "ranks": ranking["ranks"],
                         "leaderIds": [ids[i] for i in ranking["leaderIndices"]],
                         "lastIds": [ids[i] for i in ranking["lastIndices"]]}}


if __name__ == "__main__":
    cases = [{"name": name, "matrix": matrix, "weights": weights, "directions": directions,
              "official": outcome(matrix, weights, directions, .37),
              "samples": [outcome(matrix, weights, directions, v)
                          for v in [0, .01, .25, .5, .75, .99, 1, .3700000001]]}
             for name, matrix, weights, directions in CASES]
    root = Path(__file__).resolve().parents[3]
    destination = root / "Frontend/tests/features/finishedIssueDialog/sections/experimentalLab/fixtures/vikorSliderNative.json"
    destination.write_text(json.dumps(cases, separators=(",", ":")) + "\n")
