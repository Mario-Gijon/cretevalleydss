# DSS-4 EDAS numeric evidence

## Calculation and boundaries

New numeric EDAS executions average expert evaluations for each cell. In
contract v2, objective values remain common to all experts. A benefit is
better above its criterion average and a cost below it. The model calculates
positive and negative relative distances, weights and sums each side, then
normalizes each total by the largest total on that side. The appraisal is the
mean of the two normalized favorable measures. Higher appraisals rank ahead
within this set of alternatives.

The reference is Keshavarz Ghorabaee et al., *Multi-Criteria Inventory
Classification Using a New Method of Evaluation Based on Distance from Average
Solution (EDAS)*, equations 6–14 and Tables 5–7
([primary paper](https://informatica.vu.lt/journal/INFORMATICA/article/779/file/pdf)).
The native implementation agrees with the existing provider on regular
numeric inputs. The provider returns NaN for the tested zero-mean,
negative-mean and flat examples.

An informative criterion with positive weight requires a strictly positive
average. No translation, absolute-value correction or epsilon is applied.
Constant criteria contribute zero, including constants at zero or below.
Zero-weight criteria do not affect the calculation. If no weighted criterion
distinguishes alternatives, the DSS uses the symmetric score 0.5 and shared
rank 1. This is a DSS convention and the normalized components are undefined.
An all-tied score can also occur with defined normalized components.

Decimal input and equal-expert means are retained as fractions. Exact scores
determine competition ranks, including shared ranks and skipped positions.
Stable IDs order rows within a tie. Display rounding never establishes a tie.
Discrete values are checked against the existing step tolerance of 1e-9 and
then placed on the exact domain grid. Duplicate alternative, criterion or
expert IDs and inconsistent inputs are rejected.

New results carry `edasRanking.version = 1` with the frozen matrix, directions,
weights, exact scores and ranks, and `edasDistances` with the components.
The stage and ordinary compatible scenario adapters validate the EDAS evidence
before accepting shared ranks. Existing general v1/v2 guards remain unchanged.
Historical unmarked results are preserved and receive neutral ranking
decoration without inferred ties or distances. No official result is rewritten.

## Analysis and sensitivity

Summary supplies three evidence-backed findings. Analysis describes the
direction-aware distance matrix and weighted favorable/unfavorable totals.
Expert contrasts compare recorded evaluations of the same cell when identities
and values are available. They do not establish expert influence. The
relationship and comparison views keep independent scales unless the existing
comparison machinery can establish a common meaning.

Weight Sensitivity is read-only. The authenticated endpoint
`GET /issues/finished/:id/edas/weight-sensitivity` accepts a criterion ID,
execution attempt ID and an optional snapshot hash. It checks access and the
applied official snapshot, then requests one bounded native batch. Each of
the 101 grid weights is calculated from the frozen matrix. The recorded
weight is also included when off-grid. Other weights retain their relative
proportions. A newly active criterion with a nonpositive average leaves an
undefined sample and a visible gap. Connecting lines do not establish values
between samples.

The batch is limited to 64 alternatives, 32 criteria and 10,000
alternative-criterion-sample cells, with two native calculation slots and a
4 MiB request limit. It is omitted for unsupported dimensions or when no other
positive weight can be redistributed. One synthetic warm run took 25.4 ms for
3 × 2 and 239.1 ms for 7 × 14, including the off-grid official point in the
second case. These are local CPU observations, not latency guarantees.

EDAS has no Experimental Lab or special save route. The current capability
registry, signed preview and derived-grid persistence are specific to TOPSIS
and VIKOR. Extending those contracts and their creation/save lifecycle is
outside this authorization. Ordinary compatible v1 scenarios continue through
the existing scenario workflow and its guards. No catalog, schema, existing
issue, scenario or historical evidence is migrated.

## Reproduction

The paper's Table 7 Set 1 ranks are
`[1, 4, 6, 10, 7, 8, 2, 3, 5, 9]`; the fixture is in
`DecisionModelsService/tests/models/test_edas_numeric_contract.py`.
For a compact synthetic example, use benefit/cost rows
`[[8,5],[6,4],[4,6]]` and weights `[0.6,0.4]`. Scores are
`[1,0.7,0]` and ranks `[1,2,3]`. Open the finished issue, then
Results Analysis → Visualizations for the distance views and Weight
Sensitivity. Summary and Interpretation show the corresponding evidence.
A compatible ordinary scenario can be selected in the same comparison view.
Do not use the example to infer a unique winner in a tied result.

## Verification

Focused synthetic tests cover the published table, an independent fraction
oracle, permutations, exact and near ties, flat and one-alternative cases,
zero and negative means, discrete tolerance, v2 objective/expert inputs,
tampered evidence, API responses, sensitivity endpoints and undefined gaps.
Temporary MongoDB tests cover stage/scenario persistence, existing scenario
guards, participant access, stale snapshots and absence of writes. UI tests
cover ranking tones, historical fallback, chart sampling, keyboard access,
snapshot binding and comparison regressions.

Commands used for the final model checks

```sh
PYTHONDONTWRITEBYTECODE=1 MPLCONFIGDIR="$PWD/tmp/dss4-closure/mpl" \
  ../CreteValleyDSS/DecisionModelsService/.venv/bin/python -m pytest -p no:cacheprovider -q \
  DecisionModelsService/tests/models/test_edas_numeric_contract.py \
  DecisionModelsService/tests/api/test_edas_execution_contract.py \
  DecisionModelsService/tests/models/test_borda_evidence.py \
  DecisionModelsService/tests/models/test_topsis_numeric_contract.py \
  DecisionModelsService/tests/models/test_vikor_numeric_contract.py \
  DecisionModelsService/tests/results_analysis/test_topsis_analysis.py \
  DecisionModelsService/tests/results_analysis/test_vikor_analysis.py
```

118 passed. Existing scikit-learn MDS warnings occurred in the TOPSIS
analysis tests. Backend and frontend tests ran from an isolated checkout copy
with an empty environment and temporary in-memory MongoDB.

```sh
# Backend, in the isolated copy
npm test -- tests/issues/edas/edasEvidence.integration.test.js \
  tests/issues/modelExecution/bordaRanking.integration.test.js \
  tests/issues/scenarios/vikorRankingPersistence.test.js \
  tests/issues/scenarios/bordaScenarioCompatibility.test.js \
  tests/issues/scenarios/vikorScenarioCompatibility.test.js \
  tests/issues/modelExecution/normalizeModelExecutionResult.test.js
# Frontend, in the isolated copy
npm test -- --maxWorkers=1 tests/features/finishedIssueDialog/sections/edas
npm test -- --maxWorkers=1 \
  tests/features/finishedIssueDialog/sections/dashboard/bordaEvidence.test.jsx \
  tests/features/finishedIssueDialog/sections/dashboard/bordaRankingV2.test.jsx \
  tests/features/finishedIssueDialog/sections/dashboard/rankingDecoration.test.jsx
npm test -- --maxWorkers=1 \
  tests/features/finishedIssueDialog/sections/dashboard/vikorFinalRanking.test.jsx \
  tests/features/finishedIssueDialog/sections/resultsAnalysis/vikorSensitivity.test.jsx \
  tests/features/finishedIssueDialog/sections/resultsAnalysis/vikorScenarioComparison.test.js \
  tests/features/finishedIssueDialog/sections/resultsAnalysis/alternativeRelationshipViews.test.jsx
```

The backend selection passed 42 tests. The EDAS frontend selection passed 6;
the focused Borda/TOPSIS ranking and VIKOR/comparison selections passed 59.
Independent browser checks confirmed the synthetic EDAS demo, read-only
sensitivity and existing compatible comparisons. No browser or database writes
were performed by the implementation tests against existing demos.
