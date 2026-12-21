# DSS-4 P0 and WASPAS

## Scope and baseline

This work starts from `acaf4f406c21f9e969129733c72054379eee479b` on
`feat/dss-2-base`. It covers the shared presentation contract and WASPAS.
The P0 milestone is `a8c74de4da9e7550a57fe8c0f3660f0bdb7c0a94`.
The [plan](https://app.notion.com/p/43cee569a22781d2a73cca8e959db00c) and
[guide](https://app.notion.com/p/43cee569a2278109a9efea97fad018cb) informed
the implementation. Existing results and saved analyses are left intact.
The earlier [WASPAS evidence](DSS-4-waspas-evidence.md) remains available.

## Calculation and reference

Zavadskas et al. (2012), [article](https://eejournal.ktu.lt/index.php/elt/article/view/1810),
[PDF](https://eejournal.ktu.lt/index.php/elt/article/download/1810/1468),
equations 1–6, give the classical benefit normalization `x/max(x)` and
cost normalization `min(x)/x`. DSS retains its established
`dss-range-1-to-2-v1` variant. For observed bounds `lo` and `hi`, a benefit
uses `1 + (x-lo)/(hi-lo)` and a cost uses `1 + (hi-x)/(hi-lo)`. With
normalized values `r`, the weighted sum is `A = Σwr`, the weighted product
is `G = ∏r^w`, and the combined score is `λA + (1-λ)G`.

The variants can select different leaders. For
`[[7,3,2],[6,6,9],[3,9,9],[2,1,1]]`, max/min/max, weights
`[.45,.35,.20]` and `λ=.5`, the classical scores are approximately
`[.55751756,.57119109,.37414191,.43375103]` and the DSS scores are
`[1.71935381,1.68210310,1.26845852,1.31228031]`.
Using the rounded inputs printed in Table 1, the equations yield product
`0.5671749428` and sum `0.66833654` for a1. Table 2 prints `0.4912` and
`0.6120`. For a2, `0.81731523` and `0.82882029` agree with the printed
precision. No correction to the paper is inferred.

The native kernel uses rational inputs and 60-digit decimal arithmetic for
the product and score. Ties use a relative tolerance of `1e-28` with a floor
of one, anchored to the highest score in each group. IDs order members of a
group, and competition ranks are shared. Zero weights have no effect.
Constant positive-weight criteria are removed without rescaling the remaining
weights. When no positive-weight criterion varies, the normalization is
undefined and DSS records one for both components and the blend as a neutral
convention. It reports no preferred alternative. A shared lead has no unique
preferred alternative.

The Decimal oracle covers signed benefit and cost values, constants, zero
weights, non-finite inputs, ties and `λ=0,.5,1`. The demo fixture covers 432
row and column permutations at those balances. For
`[[6,2,3],[8,7,5],[2,9,9],[5,5,9]]`, max/min/max and
`[.45,.35,.20]`, the blend at `.5` is approximately
`[1.6269779729,1.5983237338,1.1743491775,1.6199584725]`. The product
favors the last alternative and the sum favors the first. Their fixed-weight
score lines meet at approximately `λ=.3048024071`. This is a calculated
crossing, not an observed intermediate execution.

## Presentation and provenance

The Python results contract validates versioned descriptors, supported chart
data, finite scale bounds and supported controls. Shared frontend renderers
use chart types and declared capabilities. Legacy presentation remains in
separate adapters. Tests render an unknown compatible plugin through the
actual Analysis panels and guard the common dispatchers against model names.
WASPAS records the components and range-normalized profiles in the analysis
for the selected execution and phase. A recorded ranking without verified
components is preserved without inventing evidence.

The English interpretation describes recorded weights, criterion trade-offs,
additive contributions, the sum/product balance and limitations. A positive
gap below `0.01` is described without treating it as a tie. Findings contain
zero to three distinct facts. The endpoint leader groups take priority when
they differ. The shared dashboard supplies positional colors and a layout
appropriate to the number of findings. The interpretation does not claim
causality or consensus.

Balance sensitivity holds the components fixed and varies the affine blend.
Weight sensitivity recalculates both components for each weight, redistributing
the other weights proportionally. An unchanged historical vector is retained
when only the balance changes. The common score validator retains the unit
bounds for ARAS and EDAS and checks WASPAS against its retained weights and
balance. A common scale requires matching method, IDs, directions, reference
matrix, weights and balance. Scores depend on the observed ranges and are
not fractions of requirements met or universal utility units.

## Experimental Lab

The new capability is opt-in. The server verifies access and the applied
execution and binds previews to the snapshot, input and user. Confirmation
recalculates the result and checks the signed preview. Stale or altered
requests are rejected. The read and preview operations do not write official
results or scenarios.

When enabled, the server can prepare exact, univariate grids of 101 points per
input, deduplicated and bounded to 909 variants, 8 criteria, 64 alternatives,
500,000 cell-variant operations and 20 seconds. The three-criterion fixture
plans 401 distinct variants. Requests are batched at 64 or fewer. The
derived grid is keyed by execution and configuration and is the only Lab
write. With Lab off, there are no Lab calculations or grid writes. Dragging
uses a matching stored point when available and sends no preview until the
interaction ends. Off-grid inputs use the server. No interpolation or
Cartesian product is used. Tests exercise reduced-work behavior and stale
responses. Grid metrics record measured elapsed time and point count when
available. No full runtime quota or latency guarantee is inferred.

### WASPAS save boundary

The ordinary scenario flow does not bind input to a confirmed Lab result.
The separately authorized WASPAS route is
`POST /issues/finished/:id/experimental-lab/waspas/scenario`. It accepts
the version 1 `waspasScenario` contract, an exact input, the base token,
the confirmation proof and a request ID. Client scores are rejected.
The existing generic Lab save route and its TOPSIS and VIKOR guards are
unchanged.

The owner must have access to a finished numeric WASPAS issue with the
declared Lab capability enabled. Accepted experts can preview and confirm
but cannot save. The server verifies the applied official stage and attempt,
the snapshot and recorded expert weights. A distinct, user-bound confirmation
proof covers the effective vector, balance and server outcome for 15 minutes.
The model service recalculates the complete result from the frozen matrix.
The server validates the result and rechecks the base before persistence.

The scenario and execution attempt retain the original expert evaluations,
expert weights and source phase. The official stage and attempt remain
unchanged. A request ID is bound to the issue, owner, configuration and
scenario metadata. Concurrent identical requests share one attempt and
scenario. A changed configuration with the same ID is rejected. Pending
requests can be retried with the same ID. Failed attempts require a new
request. Saved executions use the existing comparison flow.

## Verification

The final regression checkpoint used a temporary source copy and a disposable
MongoDB replica set for integration tests. It passed 196 DMS tests in 11.24 s,
58 backend tests in 17.39 s and 177 frontend tests in 92.62 s. The frontend
build completed in 22.32 s with existing large-chunk warnings. The final
focused frontend rerun passed five tests in 8.53 s and the build completed
again in 23.58 s. That rerun checks changing configuration after saving.

The DMS run covered WASPAS, ARAS, EDAS, Borda, TOPSIS, VIKOR, MARCOS and
PROMETHEE VI. Backend tests cover authorization, stale tokens, invalid
evidence, concurrent retries, configuration collisions, unchanged official
evidence and Lab-off behavior. Frontend tests cover confirmation, owner-only
saving, retry IDs, input changes and comparison scales.

Principal commands, run from their respective project directories with
dependencies installed. The backend tests used a local MongoDB binary and
disabled runtime downloads.

~~~sh
cd DecisionModelsService
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python -m pytest -p no:cacheprovider -q --disable-warnings \
  tests/models/test_waspas_numeric_contract.py tests/models/test_waspas_experiments.py \
  tests/api/test_waspas_execution_contract.py tests/results_analysis/test_visualization_contract.py \
  tests/models/test_{aras_numeric_contract,edas_numeric_contract,borda_evidence,topsis_numeric_contract,vikor_numeric_contract,marcos_numeric_contract,promethee_vi_numeric_contract}.py

cd ../Backend
MONGOMS_SYSTEM_BINARY=/path/to/local/mongod MONGOMS_RUNTIME_DOWNLOAD=false \
  ./node_modules/.bin/vitest run --maxWorkers=1 \
  tests/issues/waspas/{waspasEvidence.integration.test.js,waspasExperiments.test.js} \
  tests/issues/{aras/arasEvidence.integration.test.js,edas/edasEvidence.integration.test.js,modelExecution/bordaRanking.integration.test.js,scenarios/vikorRankingPersistence.test.js,scenarios/bordaScenarioCompatibility.test.js,scenarios/vikorScenarioCompatibility.test.js,modelExecution/normalizeModelExecutionResult.test.js}

cd ../Frontend
./node_modules/.bin/vitest run --maxWorkers=1 \
  tests/features/finishedIssueDialog/sections/{waspas,aras,edas} \
  tests/features/finishedIssueDialog/sections/dashboard/{bordaEvidence.test.jsx,bordaRankingV2.test.jsx,rankingDecoration.test.jsx,vikorFinalRanking.test.jsx,vikorFindings.test.js,buildFinishedIssueDashboardData.test.js} \
  tests/features/finishedIssueDialog/sections/resultsAnalysis/{compareVisualizationScales.test.js,modelVisualizationLayout.test.js,VisualizationReadingGuides.test.jsx,visualizationReadingGuides.test.js,vikorSensitivity.test.jsx,vikorScenarioComparison.test.jsx,resultsAnalysisWorkspace.test.jsx,InterpretationPanel.test.jsx}
npm run build
~~~

The final focused rerun used
`./node_modules/.bin/vitest run --maxWorkers=1 tests/features/finishedIssueDialog/sections/waspas/waspasExperiments.test.jsx`
from Frontend.

### Dedicated synthetic runtime

The backend mount and override were checked against this checkout and
cretevalley_dss2_synthetic on the writable dss2rs replica set. Only the
existing synthetic WASPAS issue was temporarily opted into Lab. Its original
Lab settings were restored after testing. No official stage or attempt was
rewritten.

The authenticated API saved one scenario with two simultaneous requests
returning 201 and 202. An identical retry returned the same scenario with
201. The accepted expert received 403. A stale base and a request-ID
collision each returned 409. The official stage and attempt hashes matched
before and after, and all five expert weights remained 0.2.
The owner interface saved a second scenario. Its recorded balance was 0.51
because the browser automation appended to the existing input. Its test
description says sum-only, but the persisted configuration is 0.51.
The API scenario `97ada79fd24878f2ed7eb959` and interface scenario
`ee2e40900e7b45f903a6f726` both have stored analyses and remain available
for comparison.

Chromium reviewed 1440 and 390 px, Lab confirmation and save controls,
keyboard Home and End on the balance slider, and one to three selected
executions. Three executions used the carousel at both widths under the
existing layout threshold. The navigation component forces dark mode, so
light mode was reviewed with a browser-only override of that effect. The
override changed no application files. No captures or credentials are
committed.
