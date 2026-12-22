# DSS-4 F2 privacy foundation

## Access rule

An official finished issue and its immutable stage results remain visible to the
users permitted by the existing issue access check. Each additional scenario
belongs to its authenticated creator. Issue ownership and administrator status
do not grant access to another person's scenario. An accepted expert may use the
existing scenario paths for compatible models while issue access remains valid.
Leaving or hiding the issue removes that access according to the existing rules.
The server obtains the actor from the active session (`req.uid`).

The documented `IssueScenario.createdBy` identifies historical ownership.
Missing or invalid owners remain invisible. Historical scenario analysis without
the new ownership marker is withheld until regenerated for the verified owner.
No scenario ownership is inferred from the issue owner, and no migration or
backfill is performed. Existing unowned Lab samples are excluded unless they
match the deterministic official grid and its exact vector. Those coincident
historical entries have no recorded provenance, so their original producer
cannot be established.

## Route and storage inventory

Paths below are relative to `/api/issues` unless noted.

| Surface | Access and effect |
| --- | --- |
| `GET /finished/:id` | Existing issue authorization. Official fields stay shared. Scenarios, execution metadata and marked scenario analyses are limited to the actor. Historical cross-scenario source identifiers are removed from projections. |
| `GET /finished/:id/global-analysis` | Official base only, with existing issue authorization. |
| `POST /finished/:id/results-analysis/reload` | Validates all requested base/scenario keys before generating any of the maximum three analyses. Scenario lookup requires issue and owner. Cache reads and writes include the scenario owner and privacy version. |
| `GET /:id/scenarios`, `GET /scenarios/:scenarioId` | Issue access plus `createdBy`. A foreign or unowned direct ID is unavailable. Lists and details redact historical private source references. |
| `POST /:id/scenarios` | Ordinary compatible-model execution or the existing TOPSIS Lab contract. Checks issue access and model compatibility. Persistence requires actor-owned successful scenario attempts. TOPSIS request IDs and reuse are scoped to actor and issue. |
| `DELETE /scenarios/:scenarioId` | Requires both issue access and scenario ownership. Deletes that scenario and its matching analysis only. The issue owner has no standalone deletion right over expert scenarios. There is no scenario edit route. |
| `GET /finished/:id/experimental-lab`, `POST .../preview`, `.../run`, `.../sensitivity`, `.../slider-curve` | Existing TOPSIS numeric evidence and base-token checks remain. Official deterministic grid is shared. Ad hoc runs, sensitivity and legacy curve caches are actor scoped and are not written into the shared Lab document. Lab-off behavior remains available where it existed. |
| `.../experimental-lab/vikor`, `.../vikor/weights`, `.../vikor/weight-sensitivity`, `POST .../vikor/preview`, `.../vikor/weights-preview`, `.../vikor/scenario` | Existing VIKOR scientific, capability and v2/v3 checks remain. Authorized actors get their own signed preview. Save and recovery use actor-specific request IDs and evidence. |
| `.../experimental-lab/waspas`, `POST .../waspas/preview`, `.../waspas/confirm`, `.../waspas/scenario` | Existing WASPAS evidence checks and actor-bound preview/confirmation remain. Save, recovery and idempotency are scoped to the actor and issue. |
| `GET /finished/:id/{waspas,marcos,aras,edas}/weight-sensitivity` | Existing authorized, read-only model-specific evidence paths. No new save engine is introduced. |
| `/api/admin/issues` and `/api/admin/issues/:id` | Existing admin issue views retain official data. Scenario counts/details include only the current actor's scenarios on issues they can access. |
| History and analysis generation | The history projection selects official attempts and actor-owned scenario attempts. A scenario analysis selects that scenario's attempts. Base analysis and the internal export without an actor omit scenarios. Event projections exclude other scenario attempts. |
| Issue lifecycle | Permanent whole-issue cleanup and account reference bookkeeping retain their existing system behavior. Finished-issue hiding can trigger whole-issue cleanup after all visible users have hidden it. This is separate from the standalone scenario delete route. |
| Browser | Finished payload state is keyed by account and issue and rejects late responses after a scope change. The dialog remounts on account or issue changes to clear drafts. Lab availability and preview caches include the account. Issue API responses use `private, no-store`. Existing save controls allow authenticated participants; the server decides access. |

The stored scenario's `createdBy` is the authority for reads. Execution attempts
also require matching `actorUser`, `actorType`, issue and scenario scope during
reuse and persistence. A repeated request from another actor cannot reuse the
first actor's attempt or scenario. Official model results, versioned evidence
validation and existing compatibility checks remain unchanged.

## Contract and historical limits

- The old OpenAPI description allowed an issue administrator to delete another
  user's scenario. The two checked-in API specifications now describe the
  private behavior. Consumers that relied on shared scenario lists, comparisons
  or deletion must use their own scenario IDs.
- Legacy analysis documents lack a verifiable analysis-owner marker. They are
  hidden and can be regenerated through the existing reload route for the
  owner. Existing unique `issue + executionKey` indexing is retained. An
  unexpected conflicting marked document fails closed and needs review.
- Older TOPSIS reuse can contain a foreign scenario source. Source identifiers
  are removed from user projections while preserving the owner's result values.
  The original stored records are not rewritten.
- The TOPSIS save path uses its existing base token and vector hash, without a
  signed expiring confirmation. VIKOR and WASPAS have separate signed contracts.
  These existing differences remain visible. A unified confirmation contract or
  additional model-specific engine requires a separate reviewed tranche.
- Model compatibility alone does not establish support for Lab confirmation.
  The existing v1/v2 guards and explicit Lab capabilities remain in force.
  Historical records with invalid scientific evidence remain unavailable.
- No production database, migration, deployment or active stack was used.

## Synthetic verification

Run from the repository root with the project's installed dependencies and a
local MongoDB Memory Server binary available. The test setup creates a
temporary replica set and clears its test database. Do not supply a production
connection string. If the binary is already installed, set
`MONGOMS_SYSTEM_BINARY` to its path and `MONGOMS_RUNTIME_DOWNLOAD=false`.

```bash
cd Backend
env -u MONGODB_URI -u MONGODB_DB_NAME -u UX12_DISPOSABLE_MONGODB_URI \
  -u FIX04A_E2E_INTERNAL -u E2E_ISOLATED_STACK \
  npm test -- tests/issues/scenarios/privateScenarioAccess.integration.test.js \
  tests/issues/scenarios/scenarios.test.js tests/issues/scenarios/scenarioCreation.test.js \
  tests/issues/scenarios/labScenario.integration.test.js \
  tests/issues/scenarios/vikorLabScenario.integration.test.js \
  tests/issues/scenarios/vikorScenarioCompatibility.test.js \
  tests/issues/scenarios/bordaScenarioCompatibility.test.js \
  tests/issues/scenarios/scenarioCriteriaExpressionDomains.test.js \
  tests/issues/scenarios/loadScenarioEvaluationData.test.js \
  tests/issues/finished/finishedIssueContract.test.js tests/issues/finished/serializeScenarios.test.js \
  tests/issues/history/issueHistoryDocument.test.js \
  tests/issues/resultsAnalysis/finishedIssueExecutionAnalysis.test.js \
  tests/issues/experimentalLab/experimentalLab.integration.test.js \
  tests/issues/waspas/waspasEvidence.integration.test.js tests/issues/waspas/waspasExperiments.test.js
cd ../Frontend
npm test -- tests/features/finishedIssueDialog/finishedIssueArchitectureIntegrity.test.jsx \
  tests/features/finishedIssueDialog/sections/experimentalLab \
  tests/features/finishedIssueDialog/sections/resultsAnalysis/vikorScenarioPreview.test.jsx \
  tests/features/finishedIssueDialog/sections/resultsAnalysis/vikorWeightsLab.test.jsx
```

The fixtures exercise a creator, two accepted experts and an outsider with Lab
on and off. They cover direct IDs, list and embedded projections, analysis
comparison, deletion, persistence, scoped request reuse, stale base tokens,
legacy ownership and actor changes in the UI.

## Next phase

The proposed registry must explicitly pair a model key and an allowed
confirmation capability. Initial review candidates are listed below. Existing
read-only evidence does not authorize a save.

| Model | Existing capability and contract to review |
| --- | --- |
| TOPSIS | `topsisNumericWeightsV1`, current base/vector hash save. Specify a signed confirmation before generic adoption. |
| VIKOR | `vikorNumericWeightsV1`, current signed strategy v2 and weight strategy v3 save paths. Preserve their distinct effective inputs and evidence checks. |
| WASPAS | `waspasNumericExperimentsV1`, current signed preview and confirmation v1. Preserve exact matrix, weights and lambda checks. |
| ARAS, EDAS, MARCOS and other compatible models | No registered generic confirmation capability in this tranche. Keep read-only sensitivity where supported. Require a separately reviewed capability and evidence validator before enabling saves. |

1. Define an explicit registry of supported confirmation capabilities and
   versions per model. Keep model compatibility and scientific evidence
   validation separate. Reject unregistered models and unsupported versions.
2. Define a signed confirmation binding the authenticated actor, issue ID,
   official execution and snapshot, model and capability version, canonical
   effective configuration, result digest and expiry. Verify every binding
   before saving, and recompute or validate server-side evidence.
3. Specify actor-scoped idempotency, recovery and stale responses for each
   registered capability. Recheck issue access and the current snapshot before
   persistence. Exercise actor, issue, snapshot, configuration and expiry
   changes with synthetic fixtures.
4. Review the existing TOPSIS, VIKOR and WASPAS contracts before enabling a
   generic route. Add model-specific engines only in their own reviewed work.

## P2A — private TOPSIS save confirmation

The preceding inventory records the P1 baseline. P2A replaces its unsigned
TOPSIS Lab save contract. The private Lab decision is Mario
`1797891195.163799`. The implementation is local on the synthetic workspace.

- The closed save capability accepts only the TOPSIS model key and
  `topsisNumericWeightsV1`, version 1, on an opted-in finished issue. Existing
  issue access and official execution validation remain mandatory.
- The existing preview supplies a confirmation after a trusted server
  calculation, with the official base result available for the base vector.
  The proof uses the existing JWT secret configuration and HMAC-SHA256 with a
  separate private Lab domain. It binds the actor, issue, model, capability
  version, official token, ranking mode, official request, canonical weights,
  vector hash and displayed result digest. It expires after 15 minutes.
- The existing scenario endpoint requires the proof. It accepts no client
  scores. The existing tracked TOPSIS service materializes new variants.
  Official and previously verified actor-owned results may be reused. Before
  persistence the server rechecks access, Lab opt-in, the official snapshot,
  expiry and the outcome digest. Request IDs and replay remain scoped to the
  actor and issue. Deleted or failed saves require a new request.
- The existing editor waits for a signed preview, including for the base
  vector. Pointer release, keyboard input, visual previews and account-scoped
  state retain their existing behavior. An expired confirmation requests a
  fresh preview.
- Existing unsigned TOPSIS Lab clients must refresh and obtain a confirmation
  before saving. There is no unsigned fallback or data migration. Ordinary
  scenario compatibility and the v1/v2 guards remain unchanged. VIKOR and
  WASPAS signed routes retain their existing contracts. Their consolidation
  and EDAS registration are deferred to a separately reviewed tranche.
  ARAS, MARCOS and EDAS read-only evidence grants no save capability.
- No production migration, live demo change, new service or dependency,
  commit, push, main branch change, UJA action or deployment was performed.

### Synthetic verification

The focused backend integration suites use temporary MongoDB replica sets and
synthetic model transport. The TOPSIS tests cover v1/v2, creator and accepted
expert saves, outsider denial, foreign proofs, expired and modified proofs,
changed snapshot and vector, unsupported capability, OFF, revoked access during
execution, changed calculated results, client score rejection, actor-scoped
idempotency, pending and deleted requests, and unchanged official stage and
attempt records. Existing VIKOR, WASPAS and private-access suites were also run.
The editor tests cover signed preview gating, account switches, pointer holds,
keyboard interaction and save retries.

Run the following from the repository root with installed dependencies and a
local MongoDB Memory Server binary. Keep production connection variables unset.

```bash
cd Backend
env -u MONGODB_URI -u MONGODB_DB_NAME -u UX12_DISPOSABLE_MONGODB_URI \
  -u FIX04A_E2E_INTERNAL -u E2E_ISOLATED_STACK \
  MONGOMS_SYSTEM_BINARY=/path/to/local/mongod MONGOMS_RUNTIME_DOWNLOAD=false \
  npm test -- tests/issues/scenarios/labScenario.integration.test.js \
  tests/issues/scenarios/vikorLabScenario.integration.test.js \
  tests/issues/waspas/waspasEvidence.integration.test.js \
  tests/issues/scenarios/privateScenarioAccess.integration.test.js
cd ../Frontend
npm test -- tests/features/finishedIssueDialog/sections/experimentalLab/experimentalLab.test.jsx
```

Tests were run in a separate local copy using the existing installed
dependencies. No live DecisionModelsService or production data was contacted.

Final copied-snapshot run passed 44 backend tests across the four listed
suites and 15 frontend tests. The model transport in the integration tests
was synthetic, so this run does not establish live service or deployment
compatibility.

## P2B — private EDAS weight confirmation and save

Owner approval Mario `1797891195.163799` covers EDAS only. The earlier
inventory and P2A notes describe their respective baselines.

- The closed server registry now pairs EDAS with `edasNumericWeightsV1`
  version 1 alongside the existing TOPSIS registration. Each dedicated route
  checks its own model. VIKOR and WASPAS retain their existing contracts.
- The EDAS manifest declares the capability for new issue creation. The issue
  must explicitly opt in and be finished, inactive and accessible to the
  authenticated actor. Existing issues without the stored capability remain
  ineligible. No migration or backfill is performed.
- `GET /finished/:id/experimental-lab/edas` returns the verified official
  token and weights. `POST .../edas/preview` accepts `{base, input}`,
  using the existing Lab weight input contract. It calls the fixed EDAS
  execution route with the official request and effective weights. The response
  contains the effective weights, ranking, hash and expiring confirmation.
- `POST .../edas/scenario` accepts the existing signed Lab scenario shape
  with `targetModelId`, `scenarioName`, `scenarioDescription` and
  `experimentalLab` containing version, base, input, hash, requestId and
  confirmationToken. No client scores or endpoint paths are accepted.
  The server recalculates through the same EDAS execution contract, validates
  ranking evidence and the frozen matrix, and compares the signed outcome,
  including exact EDAS ranking and distance evidence. It checks access,
  opt-in, current snapshot and expiry again before persistence.
- Request IDs are scoped to actor and issue. Replays require the same
  fingerprint and return the actor's saved scenario. Failed or deleted
  requests require a new ID. Official stage and execution records are unchanged.
- EDAS still rejects a nonpositive average for an informative positive-weight
  criterion. Constant or inactive criteria retain their existing treatment,
  including the symmetric 0.5 score for a fully non-discriminating result.
  The native calculation is unchanged. Undefined configurations cannot produce
  a confirmation. The existing verified sensitivity snapshot limits apply.
- The browser does not yet expose the EDAS opt-in or editor. The next tranche
  should connect creation opt-in and the finished-issue weight controls to
  these fixed routes, with account-scoped drafts, signed preview gating and
  retry behavior. The API path can be exercised independently.

### Verification

The EDAS MongoMemory suite uses synthetic creator, two accepted experts and
an outsider, with both input contract versions. It checks Lab on/off,
cross-owner deletion, actor-bound proofs, expiry, stale configuration and
applied snapshots, malformed capability, result changes, revoked access,
idempotent convergence and official-record immutability. Transport uses
fixtures produced by the existing native EDAS calculation. Separate native
checks verified nonpositive informative means, flat 0.5 and rejection of
cross-model capability declarations.

Run from the root with installed Backend dependencies and a local mongod
binary. Use a disposable environment without external database variables.

```bash
cd Backend
env -u MONGODB_URI -u MONGODB_DB_NAME -u UX12_DISPOSABLE_MONGODB_URI \
  -u FIX04A_E2E_INTERNAL -u E2E_ISOLATED_STACK \
  MONGOMS_SYSTEM_BINARY=/path/to/local/mongod MONGOMS_RUNTIME_DOWNLOAD=false \
  npm test -- tests/issues/edas/edasPrivateLab.integration.test.js \
  tests/issues/edas/edasSensitivity.readonly.test.js \
  tests/issues/scenarios/labScenario.integration.test.js \
  tests/issues/scenarios/vikorLabScenario.integration.test.js \
  tests/issues/waspas/waspasEvidence.integration.test.js \
  tests/issues/scenarios/privateScenarioAccess.integration.test.js \
  tests/issues/scenarios/vikorScenarioCompatibility.test.js
```

Tests ran in an isolated workspace copy with temporary MongoMemory sockets.
The final combined run passed 58 tests across all seven listed suites.
No live model service, database, demo, migration, commit, push or deployment
was used.

## P2C — EDAS browser connection

The creation option recognizes the registered EDAS capability and preserves
explicit opt-in. The finished-issue Experimental Lab opens the existing weight
editor through the EDAS adapter. It reads the official token and weights from
the dedicated EDAS route and requests a signed server preview automatically
after edits. Saving sends the confirmed full weight vector and proof to the
dedicated EDAS scenario route. Drafts and responses are scoped to the account
and issue. A stale snapshot requires a reload, and an expired proof requires
a fresh preview. Pending saves retain their request ID for retry.

EDAS uses on-demand calculation and requires no Lab grid or new precomputation
contract. Undefined calculations cannot be saved. Weight Sensitivity retains
its separate read-only endpoint and remains available with Lab off. No
additional model, compatibility rule, or scientific calculation was added.

Focused offline checks cover the Results Analysis entrypoint, creation opt-in,
fixed transport paths, signed preview gating, stale proofs, account changes,
retry identity and read-only sensitivity. Native EDAS numeric and in-process
API tests cover the existing calculation rules. Browser checks use synthetic
responses. Live deployment and end-to-end persistence remain unverified.

## P2D — ARAS and MARCOS private weight saves

The owner decision remains Mario `1797891195.163799`. This tranche adds
`arasNumericWeightsV1` and `marcosNumericWeightsV1` to the closed save
registry. EDAS uses the same loader, preview, confirmation, parser, tracked
execution, persistence and retry workflow. TOPSIS, VIKOR and WASPAS keep their
existing contracts. No general scenario compatibility or input guard changes.

The model manifests declare the new capabilities. An issue must already
contain the matching capability and explicit Lab opt-in, be finished and
inactive, and remain accessible to the actor. Existing issues are not
backfilled. No model is activated or enabled globally. The dedicated routes
below are relative to `/api/issues`, with `model` standing for either of the
two fixed server-registered paths.

| Route | Contract |
| --- | --- |
| `GET /finished/:id/experimental-lab/{model}` | Verified official base token, hash and recorded weights |
| `POST /finished/:id/experimental-lab/{model}/preview` | `{base, input}`, with a complete weight list or a single criterion and weight. Returns a signed, expiring confirmation after server calculation. |
| `POST /finished/:id/experimental-lab/{model}/scenario` | `{scenarioName, scenarioDescription, experimentalLab}`. The Lab object contains version, base, full weights input, hash, requestId and confirmationToken. The server selects the model and endpoint. |

The base token includes the official model ID as a checked snapshot binding.
The new scenario routes reject client model IDs, URLs, scores and extra
fields. EDAS retains its existing checked `targetModelId` request field for
compatibility. Tokens bind actor, issue, model, capability, official snapshot
and request, effective weights, result evidence and expiry. The server
recalculates before saving and checks access, capability, snapshot and expiry
again before persistence. Retries converge on the actor-and-issue request ID.
Changed requests, failed saves and deleted scenarios cannot reuse that ID.
Saved scenario and execution records are private to the actor.

The official request is copied with only effective weights changed. The
loader checks the applied stage and attempt, model, directions, weights and
complete native evidence. It reconstructs the exact collective matrix from
the frozen expert evaluations and v2 objective values. Discrete expert
values use the native grid tolerance. The preview and save validate the
same matrix, directions, weights and model-specific utility evidence.
Historical results without verifiable evidence remain unavailable.

ARAS retains its observed ideal and reciprocal cost normalization. An
informative positive-weight cost requires strictly positive values.
Informative benefits require nonnegative values and a positive sum.
Inactive criteria do not affect the calculation. An undefined flat scale
retains the native neutral convention. MARCOS retains the observed ideal
and anti-ideal, the original ratios where defined, and the continuous
extension for zero anti-ideal or zero total. Its recorded weights may sum
to one within the native 0.0015 tolerance. The official point keeps those
values exactly. Edited complete vectors use the shared sum-to-one contract.
A single MARCOS weight with no other positive weight redistributes the
remainder equally. ARAS requires another positive weight for proportional
redistribution.

### Verification

The final isolated backend run passed 42 tests in six files, including 15
new Mongo integration cases, seven new evidence and capability checks, and
the EDAS regression. The native run passed 85 tests with six warnings.
The native fixtures are checked against independent rational equations and
in-process model execution. Coverage includes v1/v2, creator and two accepted
experts, outsider and foreign-ID denial, OFF and wrong model, crossed proof and
snapshot, altered weights and results, expiry, revoked access, pending and
deleted retries, and unchanged official records. Model transport is mocked
in the backend tests. The sandbox denied local socket binding on the first
run, so the successful Mongo run used approved local socket access with a
temporary replica set and an empty environment. No live service or database
was contacted.

Run from the root with a local mongod binary and the project dependencies.

```bash
cd Backend
env -i PATH="$PATH" HOME="$HOME" \
  MONGOMS_SYSTEM_BINARY=/path/to/local/mongod MONGOMS_RUNTIME_DOWNLOAD=false \
  npm test -- tests/issues/privateWeights \
  tests/issues/edas/edasPrivateLab.integration.test.js \
  tests/issues/aras/arasEvidence.integration.test.js \
  tests/issues/marcos/marcosEvidence.test.js \
  tests/issues/scenarios/privateScenarioAccess.integration.test.js
cd ..
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=DecisionModelsService \
  python -m pytest -p no:cacheprovider -q --disable-warnings \
  DecisionModelsService/tests/models/test_private_weight_contract.py \
  DecisionModelsService/tests/models/test_aras_numeric_contract.py \
  DecisionModelsService/tests/models/test_aras_weight_capability.py \
  DecisionModelsService/tests/models/test_marcos_numeric_contract.py \
  DecisionModelsService/tests/models/test_marcos_weight_view.py \
  DecisionModelsService/tests/models/test_edas_numeric_contract.py
```

### P2E follow-up

P2D performs explicit signed previews and saves on demand. No grid is
precomputed or advertised as ready. For P2E, define a bounded derived-grid
contract keyed by the official snapshot, model, capability and grid version.
When Lab is ON, calculate each single-criterion grid at the official slider
resolution of 0.01 across 0–1, including the recorded off-grid point. Keep
the other weights in their recorded proportions and preserve the MARCOS
equal-redistribution convention. Use the same canonical effective vectors
as preview and save, and native exact arithmetic for each calculation.
Record undefined domain points as gaps. Bind results to the frozen matrix,
directions, weights and full model evidence. Deduplicate identical vectors
and keep derived data separate from official results and private scenarios.

P2E also needs bounded batch size, concurrency, time and storage limits,
claim/retry handling, and measured performance on supported dimensions.
With Lab OFF there must be no grid claim, calculation, storage or transport.
Responsive acceptance remains pending until the creation opt-in and editor
are connected and checked at desktop and mobile widths, with keyboard input,
account changes, stale proofs and retries. No UI, migration, live stack,
commit, push, merge or deployment was performed in P2D.

## P2E — exact private weight grids and shared editor

EDAS, ARAS and MARCOS use the same weight editor and registered model
adapters. Creation offers opt-in only for a matching declared capability.
The existing signed preview and private scenario routes remain authoritative.
A grid result cannot authorize a save. Account changes discard drafts and late
responses, and the server rechecks the actor, official snapshot, effective
configuration, outcome and expiry before persistence.

### Calculation and storage

- After an official result is applied, an opted-in finished issue may prepare
  single-criterion samples at 0.01 intervals from 0 to 1, plus the recorded
  off-grid point. There is no Cartesian product or interpolation.
- The server constructs each vector through the signed-preview resolver.
  Proportional redistribution is retained for EDAS and ARAS. MARCOS preserves
  its recorded 0.0015 sum tolerance and shares the remainder equally when
  all other weights are zero. Unredistributable or undefined domain points
  remain gaps. Native calculations use the same exact decimal arithmetic
  and tie conventions as execution.
- The native batch validates the frozen official evidence before calculating
  canonical vectors. The backend verifies the frozen collective matrix against
  the recorded request. Identical vector hashes are deduplicated.
- Derived data lives in the existing separate slider-grid collection, keyed
  by issue, official attempt, snapshot, capability and grid version.
  Official results and private scenarios are never rewritten. Stored plans,
  vectors and the official point are checked before serving samples.
- Limits are 8 criteria for full preparation, 64 alternatives, 816 points,
  320,000 cell-vector operations, 10,000 cells per criterion grid and 4 MiB
  per stored document. Native batches contain at most 32 vectors. The
  backend allows two preparations and two on-demand requests per process,
  with sequential batches, an 8-second request timeout and a 20-second
  calculation budget. The native endpoint permits two concurrent batches
  and checks a six-second cooperative deadline between variants.
- A 45-second fenced lease prevents duplicate publication. Failed or expired
  claims may retry up to three attempts, with a 30-second delay after a
  calculation failure. A subsequent Lab read can trigger a due retry.
  Missing, invalid, busy or oversized grids fall back to a bounded
  single-criterion calculation when possible. Otherwise the editor retains
  individual signed previews. The UI labels on-demand or unavailable samples
  and never interpolates. Lab OFF performs no grid read, claim, calculation,
  storage or Lab request. Existing read-only sensitivity remains independent.

### Synthetic measurement

The following measurements used the repository benchmark, canonical server
vectors and real native calculations. Native time includes evidence validation
per batch. Wall time includes Python process startup and JSON transfer, with
no HTTP or MongoDB latency. BSON sizes are representative derived documents
without MongoDB metadata. OFF calls were zero in every case.

| Model | Alternatives × criteria | Points | Vectors | Batches | Native ms | Wall ms | BSON bytes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| EDAS | 3 × 2 | 204 | 166 | 6 | 61 | 2416 | 64326 |
| EDAS | 8 × 3 | 305 | 303 | 10 | 295 | 2656 | 152396 |
| EDAS | 16 × 4 | 408 | 405 | 13 | 1019 | 3358 | 295650 |
| ARAS | 3 × 2 | 204 | 166 | 6 | 45 | 2348 | 65138 |
| ARAS | 8 × 3 | 305 | 303 | 10 | 225 | 2648 | 153284 |
| ARAS | 16 × 4 | 408 | 405 | 13 | 607 | 3033 | 297634 |
| MARCOS | 3 × 2 | 204 | 166 | 6 | 58 | 1842 | 65146 |
| MARCOS | 8 × 3 | 305 | 303 | 10 | 238 | 1871 | 153300 |
| MARCOS | 16 × 4 | 408 | 405 | 13 | 379 | 1367 | 297650 |

The original EDAS and ARAS timings above are retained. The EDAS benchmark
initially used the recorded base vector. Its base now follows the EDAS
canonicalization path exactly, including floating-point residual adjustment.
The corrected EDAS repeat measured the following with unchanged point,
vector, batch and BSON counts.

| Alternatives × criteria | Native ms | Wall ms |
| --- | ---: | ---: |
| 3 × 2 | 70 | 2337 |
| 8 × 3 | 300 | 2604 |
| 16 × 4 | 874 | 3145 |

Reproduce from the root with installed Backend dependencies and the native
Python environment. Pass `edas`, `aras` or `marcos` to select one model.

```bash
PYTHON=/path/to/python node Backend/scripts/benchmark-private-weight-grid.mjs
```

### Focused verification

The final isolated backend run passed 40 tests in four files. MongoDB Memory
Server used a temporary replica set with database environment variables cleared.
The backend integration transport was synthetic. Native calculation and API
tests independently checked the real formulas, ties, domain gaps, evidence
rejection and bounds. The native run passed 159 tests with eight warnings,
including TOPSIS, VIKOR and WASPAS numeric regressions. The frontend run
passed 63 tests in ten files, including keyboard interaction, account changes,
save retry and existing sensitivity and editor regressions.

```bash
cd Backend
env -i PATH="$PATH" HOME="$HOME" \
  MONGOMS_SYSTEM_BINARY=/path/to/local/mongod MONGOMS_RUNTIME_DOWNLOAD=false \
  npm test -- tests/issues/privateWeights tests/issues/edas/edasPrivateLab.integration.test.js
cd ..
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=DecisionModelsService \
  python -m pytest -p no:cacheprovider -q --disable-warnings \
  DecisionModelsService/tests/models/test_private_weight_contract.py \
  DecisionModelsService/tests/models/test_aras_numeric_contract.py \
  DecisionModelsService/tests/models/test_aras_weight_capability.py \
  DecisionModelsService/tests/models/test_marcos_numeric_contract.py \
  DecisionModelsService/tests/models/test_marcos_weight_view.py \
  DecisionModelsService/tests/models/test_edas_numeric_contract.py \
  DecisionModelsService/tests/models/test_private_weight_grid.py \
  DecisionModelsService/tests/api/test_private_weight_grid_api.py \
  DecisionModelsService/tests/models/test_topsis_numeric_contract.py \
  DecisionModelsService/tests/models/test_vikor_numeric_contract.py \
  DecisionModelsService/tests/models/test_waspas_numeric_contract.py
cd Frontend
npm test -- tests/features/finishedIssueDialog/sections/experimentalLab/privateWeightEditor.test.jsx \
  tests/features/finishedIssueDialog/sections/edas/edasLab.test.jsx \
  tests/features/finishedIssueDialog/sections/edas/edasLabTransport.test.js \
  tests/features/finishedIssueDialog/sections/aras/arasSensitivity.test.jsx \
  tests/features/finishedIssueDialog/sections/marcos/marcosSensitivity.test.jsx \
  tests/features/finishedIssueDialog/sections/marcos/marcosSensitivityTransport.test.js \
  tests/features/finishedIssueDialog/sections/experimentalLab/experimentalLab.test.jsx \
  tests/features/finishedIssueDialog/sections/resultsAnalysis/vikorWeightsLab.test.jsx \
  tests/features/finishedIssueDialog/finishedIssueArchitectureIntegrity.test.jsx \
  tests/features/createIssue/createIssuePayload.test.js
```

Actual stack acceptance at desktop and mobile widths, live service latency,
and end-to-end persistence remain pending. No live demo, production database,
UJA, deployment, commit or push was used.

## P2F acceptance attempt — blocked integrated checks

The sandbox denied access to `/var/run/docker.sock` and netlink socket
inspection. A loopback request to the existing demo returned connection failure
from this sandbox; this does not establish whether the demo is running outside
it. Browser inventory contained no browsers. No MongoDB server binary was
available locally. The dedicated Compose E2E configuration specifies a private
Mongo replica set and database, but its guarded seeds require the Compose-only
host. The existing synthetic demo identity in earlier evidence could not be
reverified against its live configuration. No stack, seed, migration or data
mutation was attempted. Integrated acceptance, including actual database
privacy, official resolution, live grid latency and browser layout, is not
verified. A separately named stack with unique ports and a fresh Mongo volume
remains necessary when the required runtime is available.

Independent offline reruns used the current native sources and a scratch copy
of Backend and Frontend that matched the checkout before the test correction.
Native grid/API and numeric suites passed 159 tests (8 warnings); Borda native
evidence passed 20. Backend grid and evidence tests passed 15, and four private
editor/sensitivity frontend files passed 20. A further frontend regression run
passed 25 after correcting a stale WASPAS test: F2 permits accepted experts to
save their own scenarios. These tests do not establish live authorization.

The synthetic benchmark repeated real native calculations without HTTP or
Mongo latency. For 3×2, 8×3 and 16×4 inputs respectively, wall times in ms
were EDAS 814/2002/2871, ARAS 2052/2203/2703, and MARCOS 1432/2095/2468;
native calculation times were EDAS 20/256/875, ARAS 41/181/599, and MARCOS
60/187/986. The plans contained 204/305/408 points and 166/303/405 unique
vectors, with zero OFF calculation calls. These are offline measurements, not
actual integrated grid cost or proof of immediate browser preview.

## P2F resumed — isolated integrated validation

Scoped host access superseded the earlier sandbox-only observations: the
existing `dss-review-c9b5` stack was healthy and its frontend returned HTTP
200 on 5173. Its backend reported the documented synthetic database and mounts
this checkout. It was not used for acceptance data. The separate project
`dss4-p2f-synthetic-1222` used local images, its own network and fresh
project-scoped Mongo replica-set volume, guarded `mongo-e2e` host and
`cretevalley_e2e` database, and loopback ports 5174/5001. The repository's
guarded synthetic seeds and native manifest sync ran only there. No network
installation or migration was used. The existing demo still returned HTTP 200
after testing.

For each of EDAS, ARAS and MARCOS, new synthetic ON and OFF issues with two
accepted experts were created through the public API, evaluated and resolved
through the running native service. OFF rejected Lab access and had no grid
document. ON produced both 0–1 curves at 0.01 increments and their off-grid
official points (102 samples per curve). The official point and a tied pair
matched the recorded native result. Five selected integrated samples per model,
including the off-grid point, matched the existing independent exact-arithmetic
oracles. Additional real resolutions demonstrated a valid zero-weight point and
an undefined positive-weight domain point for each model.

On each ON issue the creator and both experts independently previewed and saved
private scenarios via the real API and MongoDB. Own list/read, replay of the
same request, cross-owner and outsider denials, rejection of a correctly signed
expired synthetic confirmation, and unchanged official stage and attempt
documents passed. A second owner scenario enabled comparison of base and two
private scenarios. This does not cover every historical scenario or a browser
account-switch race.

For the 3-alternative, 2-criterion tied fixture, a final uncontended run
measured the following. Compute response is the full official HTTP request;
grid elapsed is the server's preparation metric, including native batch HTTP
calls and validation, but excluding Mongo publication. BSON is the stored
derived document, including Mongo metadata. The grid contained 204 points,
166 unique vectors and six native batches for each model.

| Model | Compute response ms | Grid elapsed ms | Mongo BSON bytes |
| --- | ---: | ---: | ---: |
| EDAS | 139 | 49 | 63494 |
| ARAS | 203 | 86 | 64158 |
| MARCOS | 187 | 94 | 65486 |

Local Chromium checked each model at 1440 and 390 CSS pixels in the actual
dark UI: ranking, Issue info, Key findings, Alternative Relationships,
Interpretation, one through three selected executions, keyboard slider input
and no dialog overflow or literal NaN/undefined/Infinity in the Lab. The exact
stored 0.5 sample was shown before a deliberately delayed real confirmation
request was released. Captures contain only synthetic data and remain in the
private scratch directory. Light-theme acceptance is **not verified**: the
authenticated navbar currently forces dark mode. The check did not establish
all possible artificial-field absence or visual accessibility states.

The first browser pass exposed a draft validation defect: the creation wizard
sent `enableExperimentalLab`, but the server rejected it in both wizard and
submission allowlists. The field is now accepted as a boolean in both; four
focused parser tests pass, and ON/OFF draft and submission values were saved
and checked in the isolated database through the actual API. A real Chromium Borda creation, evaluation and
resolution passed after adapting the scratch smoke test to current manifest and
UI labels. No commit, push or deployment was made. Root independent review,
light-theme acceptance and remaining regressions are still required.

## P2F remaining browser checks

Root independently reran the guarded API harness successfully. These checks
used the same disposable project, its synthetic data and local Chromium; the
5173 demo was not used for writes.

- **Settled slider geometry:** EDAS, ARAS and MARCOS at 1440 and 390 CSS px
  received a real successful 0.51 preview response, then settled for 700 ms.
  The input's `aria-valuenow` was 0.51. At 1440 the track left, width and
  thumb center were 35, 1370 and 733.6875 px (relative position 0.509991);
  at 390 they were 25, 340 and 198.390625 px (0.509972). Thus the earlier
  left-edge screenshot captured an intermediate movement. No slider code was
  changed. New `dark-*-settled-lab.png` captures show the settled state.
- **Light provider fixture:** Playwright intercepted only the isolated Vite
  response for `ResponsiveNavbar.jsx` and removed the single force-dark
  statement for that browser context; it selected light mode in local storage.
  This is a test-only source response, not an ordinary navigation mode or a
  product change. All three actual dialogs were inspected at both widths.
  The root class was `light`, the computed paper palette variable was
  `#FFFFFF`, and the Lab result heading was `rgb(29, 29, 27)`. The existing
  finished-dialog glass shell still computed `rgba(7, 11, 16, 0.72)` with
  white inherited text; its light-mode header controls have visibly poor
  contrast against the dark shell. The Lab card and slider rendered in light
  colors. Light-theme visual acceptance remains **limited/FAIL** for that
  pre-existing shared-shell restriction. The `light-*-settled-lab.png` and
  `light-*-interpretation.png` captures show the actual mixed presentation.
- **TOPSIS/VIKOR/WASPAS:** Fresh synthetic ON issues were resolved through
  the real native service. Each received two real private scenarios with
  different criteria weights. Actual Chromium checked ranking, key findings,
  Alternative Relationships, one-to-three execution selection, interpretation
  and a keyboard interaction with Lab. Official stage documents remained
  unchanged. These are focused checks, not exhaustive model certification.
- **Account switch:** In actual Chromium an owner EDAS preview response was
  obtained from the server and held across logout and login as an accepted
  expert. The expert's draft name and weight were reset; after releasing the
  held response, they remained reset. The old browser request may have been
  aborted when its editor unmounted, so delivery of that response to the new
  account was not established. The expert's own scenario was visible in
  comparison while both owner scenarios were absent. Root's API run separately
  checked cross-owner and outsider denials for all three models. Seven focused
  private-editor component tests also passed. The browser switch was exercised
  for EDAS, not repeated for ARAS and MARCOS.

Synthetic scripts and captures remain under `tmp/dss4-p2f-isolated/` and the
existing `tmp/dss4-p2e-check.CNQkbL/Frontend/` scratch frontend. Reproduce
with the disposable stack running by invoking `node p2f-theme-geometry.mjs`,
`node p2f-regressions.mjs`, and `node p2f-account-switch.mjs` from that scratch
frontend directory. `P2F_THEME`, `P2F_MODEL` and `P2F_WIDTH` can select an
individual geometry case. The regression setup is
`tmp/dss4-p2f-isolated/regression-setup.mjs`. No product navbar/theme behavior,
existing official data, commit, push or deployment was changed.

## P2F final contrast correction

The shared Analysis surface now supplies a light paper background and matching
text for its panels, toolbar and navigation in light mode. Visualization
execution labels and chart axis and legend text use readable light-surface
colors. The default chart appearance and dark styling remain unchanged.
Key findings already had a light paper panel and legible cards.

The disposable 5174 browser fixture used the existing test-only navbar
response substitution to enable the light provider. The ordinary UI still
forces dark mode. The navbar, dialog shell and other tabs remain outside this
correction. Their controls and text can still have poor contrast in the
forced-light fixture, including the Summary content outside Key findings.

Synthetic EDAS, ARAS and MARCOS captures cover 1440 and 390 CSS px in both
themes. Two-execution comparisons were checked in Visualizations and
Interpretation. The computed text contrast samples for Key findings and
Interpretation passed 4.5:1. Interpretation samples reached at least 7.57:1
in light mode and 9.12:1 in dark mode. The calculation composites computed
background colors and approximates gradients using their background color.
This is a focused check, not a full accessibility audit. Settled slider
geometry remained within 0.02 of 0.51 after real preview responses.

Captures and logs are under `tmp/dss4-p2f-isolated/`, with comparison checks
in the existing scratch frontend. The focused chart appearance, architecture
and three model sensitivity suites passed 21 tests. The broader
`AnalyticalGraph.test.jsx` suite had 13 duplicate-text query failures, also
reproduced with the original chart components in the scratch baseline.
No root API validation was rerun. No commit, push or deployment was made.
