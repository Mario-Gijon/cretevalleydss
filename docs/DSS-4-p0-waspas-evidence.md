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

### Save boundary

Ordinary v1 scenarios remain compatible with their existing flow. They do
not bind an input to an authenticated Lab preview or provide its idempotent
save contract. `createIssueScenario.js` and
`buildScenarioExecutionContext.js` execute the ordinary scenario from
parameter overrides. `resolveScenarioModelParameters.js` validates those
parameters. `createLabIssueScenario.js` restricts the existing Lab save
strategies to TOPSIS and VIKOR.

Saving WASPAS from the Lab would require separate authorization for a
WASPAS-only strategy in that guarded path. It would need to require the
same issue and model, authorized user, official phase and attempt,
snapshot and expert weights, exact balance and vector, signed authoritative
result, and a request ID bound to a fingerprint. Persistence would need
idempotent attempt and scenario provenance and rejection of changed inputs.
No exception, save action or simulated save is included here.

## Verification

Focused checks run in a complete temporary copy with synthetic fixtures.
The backend integration suite uses a disposable MongoDB replica set and
synthetic sessions. It checks owner, accepted expert and stranger access,
invalid and stale tokens, preview confirmation, unchanged official snapshots,
no scenario writes, and grid behavior with Lab on and off. DMS tests cover
the native calculation and descriptor contract. Frontend tests exercise the
real shared panels, controls, slider interactions and scale guards.
The final focused runs passed 55 DMS tests in 9.64 s, 11 backend tests
in 6.10 s and 15 frontend tests in 7.83 s. The frontend build completed
in 19.96 s. These are observed local test and build times.

From the project directories, with dependencies installed

```sh
cd DecisionModelsService
python -m pytest -p no:cacheprovider -q --disable-warnings \
  tests/results_analysis/test_visualization_contract.py \
  tests/models/test_waspas_experiments.py \
  tests/models/test_waspas_numeric_contract.py \
  tests/api/test_waspas_execution_contract.py

cd ../Backend
./node_modules/.bin/vitest run \
  tests/issues/waspas/waspasEvidence.integration.test.js \
  tests/issues/waspas/waspasExperiments.test.js

cd ../Frontend
./node_modules/.bin/vitest run \
  tests/features/finishedIssueDialog/sections/waspas/waspasArchitecture.test.jsx \
  tests/features/finishedIssueDialog/sections/waspas/waspasExperiments.test.jsx \
  tests/features/finishedIssueDialog/sections/waspas/declaredGraphControls.test.jsx \
  tests/features/finishedIssueDialog/sections/resultsAnalysis/compareVisualizationScales.test.js
npm run build
```

The focused regression checkpoint also covered ARAS, EDAS, Borda, TOPSIS,
VIKOR, MARCOS and PROMETHEE VI. Earlier runs passed 169 DMS, 46 backend and
97 frontend tests. The production frontend build completed with existing
large-chunk warnings.

### Runtime and remaining review

The dedicated synthetic Docker project and its overrides were verified before
read-only runtime checks. The backend points to
`cretevalley_dss2_synthetic` on the dedicated `dss2rs` replica set.
An authenticated read of the existing WASPAS execution returned 101 valid
weight samples and rejected a stale snapshot with 409. The official stage
and attempt remained unchanged. No demo data was created or modified.

The existing synthetic issue has not opted into the new Lab. It was left
unchanged. A browser surface was unavailable, so real 1440/390 px light/dark
review, keyboard navigation and comparison of one to three executions remain
pending. A live opted-in Lab smoke requires an authorized synthetic issue.
The save extension remains pending separate approval.
