# DSS-4 · Numeric WASPAS evidence

## Source and calculation

Zavadskas et al., *Optimization of weighted aggregated sum product assessment* (2012), [article](https://eejournal.ktu.lt/index.php/elt/article/view/1810), [PDF](https://eejournal.ktu.lt/index.php/elt/article/download/1810/1468), [DOI](https://doi.org/10.5755/j01.eee.122.6.1810), equations 1–6.

The paper uses `x / max(x)` for benefits and `min(x) / x` for costs. DSS has historically used an oriented range normalization. New numeric executions explicitly record the variant `dss-range-1-to-2-v1`. For observed bounds `lo` and `hi`, DSS uses `1 + (x − lo)/(hi − lo)` for benefits and `1 + (hi − x)/(hi − lo)` for costs. With normalized values `r`, the components are `A = Σ w r` and `G = ∏ r^w`, and the score is `λ A + (1 − λ) G`. Higher scores are preferred.

The two normalizations can produce different winners. For `[[7,3,2],[6,6,9],[3,9,9],[2,1,1]]`, directions max/min/max, weights `[.45,.35,.20]` and `λ=.5`, the classical scores are approximately `[.55751756,.57119109,.37414191,.43375103]`. DSS produces `[1.71935381,1.68210310,1.26845852,1.31228031]`. Changing the normalization would change the established ranking.

An independent calculation from the rounded normalized values and weights printed in the paper’s Table 1 gives product `0.5671749428` and sum `0.66833654` for a1. Table 2 prints `0.4912` and `0.6120`. The same calculation gives product `0.81731523` and sum `0.82882029` for a2, consistent with Table 2 at its printed precision. The tests retain the printed inputs and document the discrepancy without inferring a correction.

## Domain, weights and ties

- Numeric continuous and discrete evaluations support benefit and cost criteria, including negative values and zero. Non-finite values are rejected. Recorded expert weights determine the collective matrix.
- Zero-weight criteria do not affect the score. Positive-weight constant criteria are removed. Remaining weights keep their recorded values and are never silently rescaled. The effective weight can therefore be below one.
- If no positive-weight criterion varies, its range cannot be normalized. DSS records one for both components and the combined score as a neutral convention, with `scaleDefined = false` and no preferred alternative. A shared lead has no unique preferred alternative.
- Inputs and range normalization use exact rational values. The native product and score use 60-digit decimal arithmetic. Score groups use a relative tolerance of `1e-28` with a floor of one, anchored to the highest score in each group. Tied alternatives share competition ranks, with IDs determining their display order.
- `waspasRanking` version 1 records IDs, directions, weights, λ, exact matrix, decimal scores, ranks and leader groups. `waspasComponents` records the normalized matrix and the sum, product and combined scores. Historical results without this evidence remain as recorded. No migration or retroactive tie claims are made.

## Reading the result

Summary provides three findings. When the valid leader groups at the product and sum endpoints differ, that change takes priority. Otherwise the findings describe a verified component difference, criterion weight or trade-off as available. Interpretation describes the observed compensations and any removed constant criteria. It makes no causal or consensus claim.

The component chart shows the sum, product and blend. The profile heatmap uses each criterion’s observed range from one to two. These values are not fractions of requirements met or universal utility units. Compared executions use common scales only when the method, IDs, directions, exact reference matrix, weights and λ match. Otherwise the views retain independent scales.

Balance sensitivity holds the components fixed and uses the exact affine relationship in λ. Weight sensitivity holds λ fixed, varies one criterion and proportionally redistributes the others. Both components are recalculated at each weight. The read-only grid has 101 samples from zero to one and includes the official weight if off-grid, for at most 102 samples. Lines between weight samples are for reading only.

The authenticated endpoint checks issue access, the applied execution, request and result snapshots, model parameters and evidence. It returns an execution ID and snapshot hash. Subsequent requests reject stale hashes. It limits grid dimensions, request size and concurrent work. The shared validator keeps ARAS and EDAS scores within `[0,1]` and checks WASPAS against bounds derived from the sampled retained weights and λ. The endpoint does not write results or scenarios.

Ordinary compatible v1 scenarios use the existing execution flow. Experimental Lab v2, its allowlist and save contract remain unchanged. No demo data or captures are created by this change.

## Verification

The Decimal oracle covers signed benefit/cost inputs, constants, zero weights, ties, λ endpoints and the provider’s regular range variant. Tests cover 432 row/column permutations at λ zero, one half and one. For `[[6,2,3],[8,7,5],[2,9,9],[5,5,9]]`, max/min/max and `[.45,.35,.20]`, the blend at `.5` is approximately `[1.6269779729,1.5983237338,1.1743491775,1.6199584725]`. The product favors the last alternative and the sum favors the first. The two scores meet at approximately `λ=.3048024071`.

The focused checks passed 173 Decision Models Service tests, 51 backend tests, 165 frontend tests and the production frontend build. Backend integration covers authenticated sessions, owner and accepted expert access, denied access, stale hashes, invalid evidence and samples, unchanged snapshots and ordinary v1 scenarios. MongoDB tests use an isolated temporary replica set. Two separate `VisualizationsPanel` tests failed identically on the unchanged base, so they are excluded from the passing frontend count. The build reports existing large-chunk warnings.

The root review reported a real smoke with the synthetic issue, authenticated weight samples, stale-token rejection, unchanged historical results and desktop and 390 px views. The smoke and private captures are managed separately from this commit.

Principal commands from the repository root, with the respective project dependencies installed

```sh
python -m pytest -p no:cacheprovider -q --disable-warnings \
  DecisionModelsService/tests/models/test_waspas_numeric_contract.py \
  DecisionModelsService/tests/api/test_waspas_execution_contract.py \
  DecisionModelsService/tests/models/test_matrix_executors.py \
  DecisionModelsService/tests/models/test_aras_numeric_contract.py \
  DecisionModelsService/tests/models/test_edas_numeric_contract.py \
  DecisionModelsService/tests/models/test_borda_evidence.py \
  DecisionModelsService/tests/models/test_topsis_numeric_contract.py \
  DecisionModelsService/tests/models/test_vikor_numeric_contract.py \
  DecisionModelsService/tests/results_analysis/test_topsis_analysis.py \
  DecisionModelsService/tests/results_analysis/test_vikor_analysis.py \
  DecisionModelsService/tests/api/test_aras_execution_contract.py \
  DecisionModelsService/tests/api/test_edas_execution_contract.py

cd Backend
npm test -- tests/issues/waspas/waspasEvidence.integration.test.js \
  tests/issues/aras/arasEvidence.integration.test.js \
  tests/issues/edas/edasEvidence.integration.test.js \
  tests/issues/modelExecution/bordaRanking.integration.test.js \
  tests/issues/scenarios/vikorRankingPersistence.test.js \
  tests/issues/scenarios/bordaScenarioCompatibility.test.js \
  tests/issues/scenarios/vikorScenarioCompatibility.test.js \
  tests/issues/modelExecution/normalizeModelExecutionResult.test.js

cd ../Frontend
npm test -- --maxWorkers=1 tests/features/finishedIssueDialog/sections/{waspas,aras,edas} \
  tests/features/finishedIssueDialog/sections/dashboard/{bordaEvidence.test.jsx,bordaRankingV2.test.jsx,rankingDecoration.test.jsx,vikorFinalRanking.test.jsx,vikorFindings.test.js,buildFinishedIssueDashboardData.test.js} \
  tests/features/finishedIssueDialog/sections/resultsAnalysis/{compareVisualizationScales.test.js,modelVisualizationLayout.test.js,VisualizationReadingGuides.test.jsx,visualizationReadingGuides.test.js,vikorSensitivity.test.jsx,vikorScenarioComparison.test.js,resultsAnalysisWorkspace.test.jsx,InterpretationPanel.test.jsx}
npm run build
```

## Later P0 and save authorization

The subsequent [P0 and WASPAS evidence](DSS-4-p0-waspas-evidence.md)
documents the separately authorized WASPAS-only save contract, its tests,
and the isolated synthetic runtime review. The calculation and historical
results described above remain unchanged.
