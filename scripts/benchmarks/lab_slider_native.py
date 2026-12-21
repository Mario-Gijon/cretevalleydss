"""In-memory native TOPSIS batch benchmark. Run with PYTHONPATH=DecisionModelsService."""
import json
import statistics
import time

from models.topsis.experimental_lab import run_weight_lab
from models.topsis.numeric_contract import numeric_topsis


def measure(action, repeats=5):
    wall, cpu = [], []
    for _ in range(repeats):
        start, process = time.perf_counter(), time.process_time()
        action()
        cpu.append((time.process_time() - process) * 1000)
        wall.append((time.perf_counter() - start) * 1000)
    return {"wall_ms_median": round(statistics.median(wall), 3),
            "cpu_ms_median": round(statistics.median(cpu), 3)}


def run(rows, cols):
    matrix = [[1 + ((i + 3) * (j + 7) * 17 + i * i + j * 13) % 97
               for j in range(cols)] for i in range(rows)]
    weights = [1 / cols] * cols
    directions = ["min" if j % 3 == 0 else "max" for j in range(cols)]
    evidence = numeric_topsis(matrix, weights, directions,
        alternative_ids=[f"a{i}" for i in range(rows)],
        criterion_ids=[f"c{j}" for j in range(cols)])["numericEvidence"]
    variants = []
    for i in range(101):
        x = i / 100
        variants.append({"hash": f"{i:064x}",
                         "weights": [x] + [(1 - x) / (cols - 1)] * (cols - 1)})

    def batch():
        return run_weight_lab({"evidence": evidence, "rankingMode": "competition", "variants": variants})

    sample = [variants[i] for i in [0, 9, 18, 27, 36, 45, 54, 63, 72, 81, 90, 100]]

    def singles():
        return [run_weight_lab({"evidence": evidence, "rankingMode": "competition", "variants": [v]})
                for v in sample]

    full = {entry["hash"]: entry for entry in batch()["variants"]}
    for result in singles():
        entry = result["variants"][0]
        assert entry == full[entry["hash"]]
    return {"shape": [rows, cols], "single_requests": len(sample), "batch_requests": 1,
            "batch_points": 101, "singles": measure(singles), "batch": measure(batch)}


if __name__ == "__main__":
    print(json.dumps([run(5, 5), run(32, 12), run(64, 64)], indent=2))
