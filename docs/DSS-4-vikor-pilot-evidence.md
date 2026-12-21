# DSS-4 VIKOR pilot

## Scope and scientific reference

The pilot starts from `1360faf229f442b2f942b162017d57400cf17c9b` on
`feat/dss-2-base`. It uses the P0 descriptors and the existing VIKOR-specific
Lab and scenario routes. Existing executions and scenarios remain stored as
they were. The common views select declared capabilities. Legacy presentation
adapters remain available for saved analyses.

The reference is [Opricovic and Tzeng, 2004](https://doi.org/10.1016/S0377-2217(03)00020-1).
The independent test oracle uses rational arithmetic for weighted shortfalls,
S, R, Q, the advantage condition C1, the stability condition C2, and the
compromise set. Lower Q ranks ahead. The display score is 1−Q. A Q leader and
a member of the compromise set have different meanings.

The approved DSS extension gives a constant positive-weight criterion zero
shortfall and a flat active S or R term zero contribution. It retains the
recorded weights and v. Such cases do not certify a 2004 compromise set.
All-equal Q values have no unique leader. Exact rational comparisons determine
new ranks and threshold decisions before JSON conversion. A tied second
position that would require an arbitrary choice leaves the compromise
uncertified. Historical evidence without the native marker is checked
conservatively. Near-equal stored shortfalls do not establish distinct leaders
or a criterion trade-off. No migration or opening-time model execution is performed.

## Presentation and experiments

The analysis verifies stored evidence by execution and phase. The Markdown report explains the recorded weights, overall shortfall,
worst individual shortfall, compromise and sensitivity in plain English.
The verified full-execution report owns its headings and is not combined
with duplicate general or stage introductions. The native evidence and
mathematical checks remain unchanged. Zero to three findings are generated from supported facts.
Strategy sensitivity holds the matrix and weights fixed and uses the affine
Q relation. Weight sensitivity recalculates S/R for each redistributed vector
at the recorded v. The two controls have separate data and explanations.
The chart lines have no point markers and keyboard inspection reports exact
recorded samples.

The opt-in requires both `enableExperimentalLab=true` and the explicit
`vikorNumericWeightsV1` capability. The dedicated VIKOR save route verifies
the owner, applied official snapshot, input hash and signed preview. The
server recomputes the result. Existing v2 strategy and v3 combined contracts
remain separate from the generic scenario route. Request IDs support
idempotent retries and reject changed payloads.

The bounded precomputation stores 101 exact points per eligible one-variable
curve. A strategy grid reuses S/R only for the same verified matrix,
directions and weight vector. Each different weight vector recomputes S/R.
Lab OFF skips preparation. Work and size limits can prevent precomputation,
in which case supported requests calculate samples on demand. No Cartesian
product is generated. The official execution remains unchanged.

## Synthetic runtime verification

The local stack was checked against the writable `dss2rs` primary
`mongo-dss2:27017` and database `cretevalley_dss2_synthetic`. The backend
and model service mounted this checkout. Only the existing synthetic issue
`6b284db9df874bb1ce8b4174` was used. Its Lab settings were temporarily enabled
and restored after verification. The official stage and attempt hashes were
identical before and after the saves.

The real API saved a v3 combined experiment with v=0.85 and weights
`[0.2, 0.7, 0.1]`, and a v2 strategy experiment with v=0. Their scenario IDs
are `4d569689803355068a12e99e` and `099a9c4a69a33b78bb9c334f`.
The same combined inputs were also saved through the owner interface as
`f32a4837968de2ef001268a4`. Its stored analysis was verified.
The original weights were `[0.325, 0.35, 0.325]`. The saved scenarios and
derived grid were retained as synthetic evidence.
The grid contained 404 points across four curves, with 3,636 work units.
The stored preparation time was 325 ms.

| Check | Result |
| --- | --- |
| Lab OFF | PASS, HTTP 409 |
| Participant save | PASS, HTTP 403 |
| Stale snapshot | PASS, HTTP 409 |
| Client-supplied scores | PASS, HTTP 400 |
| Concurrent identical saves | PASS, HTTP 201 and 202 |
| Identical retry and changed-name collision | PASS, HTTP 201 with same ID and HTTP 409 |
| Combined save through the owner interface | PASS, saved and read back |
| Criterion curve | PASS, 101 precomputed samples |
| Official stage and attempt unchanged | PASS |
| Chromium 1440 and 390, dark and light | PASS, visualizations, interpretation and Lab |
| Comparison with one, two and three executions | PASS, carousel used when columns did not fit |
| Keyboard Home/End and page width | PASS, both sizes and themes |

The light-theme run used a browser-only response override because the
navbar forces dark mode in the application. No source or theme setting was
changed for that check. Screenshots are private local files in
`/tmp/dss4-vikor-evidence-private/` when available. They are not committed.

The recorded base findings for the synthetic case were

1. **Different strengths:** North design has the smallest overall shortfall, while Central design has the smallest setback on their most challenging criterion.
2. **Which options to consider:** The compromise set contains North design and Central design. The first option did not pull far enough ahead on the combined measure to stand alone.
3. **The lead changes with the focus:** Focusing only on the largest setback puts Central design first. Focusing only on the overall shortfall puts North design first.

Editorial acceptance was rechecked after reloading the same synthetic demo.
Each report section appeared once, the three findings above appeared in Summary,
and the display showed 0.817, 0.5 and 0.081 while retaining exact score detail.
The comparison with the two existing synthetic scenarios had no page-width
overflow at 1440 and 390 CSS pixels. No scenario was created or resaved in
this editorial check. The earlier capture runs remain the evidence for the
light-theme override, Lab and save workflows.

## Test evidence

| Area | Result |
| --- | --- |
| DecisionModelsService | PASS, 294 tests in 11.93 s, including 432 oracle combinations |
| Backend VIKOR and related contracts | PASS, 68 tests in 28.63 s |
| Backend other-family regressions | PASS, 62 tests in 22.52 s |
| Frontend related views and Lab | 312 passed, 2 failed in 88.53 s |
| Frontend baseline comparison | The same two ResultsAnalysisView heading assertions fail on the clean base |
| Frontend build | PASS, 16.70 s, existing large-chunk warnings |

The frontend failures expect headings for the comparison carousel. The
unchanged carousel presents accessible tabs. They are reproduced on the
baseline. Full repository suites and production environments were not run.
Python tests required native thread support. The sandboxed HTTP test run
timed out while starting a worker thread.

### Commands

Run from the indicated directory with the project's test dependencies.

```bash
cd DecisionModelsService
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python -m pytest -p no:cacheprovider -q --disable-warnings \
  tests/models/test_{waspas_numeric_contract,vikor_numeric_contract,vikor_reference,vikor_pilot_oracle,aras_numeric_contract,edas_numeric_contract,borda_evidence,topsis_numeric_contract,marcos_numeric_contract,promethee_vi_numeric_contract,waspas_experiments}.py \
  tests/api/test_{waspas_execution_contract,vikor_execution_contract,vikor_strategy_lab,vikor_weight_experiment,aras_execution_contract,edas_execution_contract,marcos_execution_contract,promethee_vi_execution_contract}.py \
  tests/results_analysis/test_{vikor_analysis,visualization_contract,topsis_analysis}.py

cd ../Backend
./node_modules/.bin/vitest run --maxWorkers=1 \
  tests/issues/scenarios/vikorLabScenario.integration.test.js \
  tests/issues/experimentalLab tests/issues/scenarios/vikorRankingPersistence.test.js \
  tests/issues/scenarios/vikorScenarioCompatibility.test.js

# Other-family regression selection
./node_modules/.bin/vitest run --maxWorkers=1 \
  tests/issues/{aras/arasEvidence.integration.test.js,edas/edasEvidence.integration.test.js,marcos/marcosEvidence.test.js,prometheeVi/prometheeViEvidence.test.js,waspas/waspasEvidence.integration.test.js,waspas/waspasExperiments.test.js,modelExecution/bordaRanking.integration.test.js,modelExecution/normalizeModelExecutionResult.test.js,scenarios/bordaScenarioCompatibility.test.js,scenarios/vikorScenarioCompatibility.test.js,scenarios/vikorRankingPersistence.test.js}

cd ../Frontend
./node_modules/.bin/vitest run --maxWorkers=2 \
  tests/features/finishedIssueDialog/sections/{resultsAnalysis,experimentalLab,aras,edas,waspas,marcos,prometheeVi}
./node_modules/.bin/vite build
```

Backend tests used a disposable in-memory replica set with the locally
available MongoDB binary and `MONGOMS_RUNTIME_DOWNLOAD=false`. The other
family regression command selected their evidence, persistence and
compatibility tests. Browser screenshots and temporary authentication
material are excluded from Git.
