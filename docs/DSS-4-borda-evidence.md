# DSS-4 Borda evidence

## Calculation

Borda averages expert evaluations for each alternative and criterion before
assigning unweighted positional points to the collective values. Higher benefit
values and lower cost values receive more points. With n alternatives, the
positions receive n through 1 points. Equal collective values share the mean
of the points for their occupied positions. Equal totals receive the same
competition rank, with the next rank skipping the occupied positions. IDs
order rows within a shared rank for stable display only.

The existing cleaner removes constant columns if any column varies. If all
columns are constant, it retains all of them. Points are calculated in doubled
integers, so half-points and equality are exact. No displayed rounding is used
to decide a tie. Differences in raw evaluation size do not affect points unless
the order changes. Experts do not submit ranked ballots.

For benefit/cost rows A=(7,5), B=(7,6), C=(3,7), the points are
A=(2.5,3), B=(2.5,2), C=(1,1). Totals are 5.5, 4.5, 2 in any row order.
For benefit/benefit rows (3,2), (2,3), (1,1), totals are 5, 5, 2 and
ranks are 1, 1, 3. The strict mixed example
`[[9,4,4],[7,2,7],[4,9,9],[2,6,2]]` gives 9, 10, 7, 4 for
benefit/cost/benefit.

## Version and presentation

New executions carry `bordaRanking.version = 2` in raw output. The service and
backend independently check the collective matrix, retained columns,
directions, doubled points, totals, order and ranks. The Borda-specific
normalization permits these verified shared ranks without changing the general
v1/v2 guards. Stage and ordinary compatible scenario results retain the
evidence. Historical v1 results and unmarked results are never rewritten or
reinterpreted as v2. The old provider's double sort could assign different
points to equal values depending on input order. For the first example it
could yield 6, 4, 2 or, after swapping A and B, 5, 5, 2 in B/A/C order.
The v1 analysis continues to report that limitation.

Verified v2 results support shared-rank colors, the shared square relationship
matrix, and a criterion-points heatmap or stacked bars in official rank order.
The relationship matrix displays execution-relative score separation. Its
diagonal is zero and reciprocal cells agree. This measures separation in
total points, not similarity of criterion profiles.
Each bar uses the same points scale within its result. Unverified evidence
retains the recorded result without inferred contributions. Interpretation
compares criterion positions and only describes individual submissions when
their numeric mean matches the frozen collective matrix. Such a comparison
does not establish expert influence or consensus.

Borda remains unweighted and has no Experimental Lab or sensitivity workflow.
No catalog, historical record, generic scenario compatibility policy or other
model calculation changes.

## Checks

Focused isolated tests cover the fraction oracle across permutations,
benefit/cost directions, partial and complete ties, constant columns,
duplicate names and IDs, versioned evidence, Markdown escaping, route
responses, persistence and existing scenario guards. UI tests cover verified
ranking colors, both point views, keyboard focus, light/dark styling and
comparison regressions. The separate [T0 closure](DSS-4-t0-closure.md) records
the earlier baseline checks.

## F1 gate audit

| Borda check | Result and evidence |
| --- | --- |
| Scientific contract and oracle | PASS — `test_borda_evidence.py`, 20 tests. Independent fraction allocation over permutations checks midpoint ties, mixed directions, competition ranks, exact scores, constant columns and single alternatives. Missing and non-finite submissions are rejected. No calculation changes. |
| Decision Plugins and capabilities | PASS — real `build_model_manifest()` output passed `validateSyncableManifestModel` and `buildManifestTechnicalProjection`. `models/borda/definition.py` declares issue / alternativeCriteriaMatrix, numeric continuous and discrete, criterion types, no weights or consensus. Backend evaluation structure registry supplies the matrix contract. The analysis loader discovers Borda's hook. No Borda parameter, weighting stage, sensitivity or Lab capability is declared. |
| Evidence and guards | PASS — backend validator accepted two DMS-generated synthetic results and rejected two altered point matrices. `bordaScenarioCompatibility.test.js`, `normalizeModelExecutionResult.test.js`, `analysisContext.test.js` and `projectExecutionAnalysisContext.test.js` passed, 34 tests total. No save guard changes. Database persistence was not rerun. |
| Analysis and findings | PASS — focused Borda dashboard, relationship, guide and execution-container tests passed within the 64-test frontend run. Sparse findings now omit redundant cards and phase mismatches retain one evidence limit. The chart uses the shared heading and Info. Existing saved results remain unchanged. |
| Comparison and pilot UI | PASS — `resultsAnalysisWorkspace.test.jsx` and `compareVisualizationScales.test.js` passed with the dashboard rerun, 52 tests total. Synthetic comparison fixtures cover shared layout and independent scales. No incompatible scenario was enabled. |
| Pilot DMS regression | FAIL — `test_topsis_h3.py` / `test_vikor_analysis.py` gave 29 passed and 1 failed. The unchanged TOPSIS test fixture omits `alternativeId` required by `_closeness_chart`, raising KeyError. Reproduced from an independent archive of the exact 0e9e2fc9 baseline (1 failed, 1 passed); outside F1 scope. |
| Synthetic browser demo | PASS — checked the existing synthetic Borda issue in Summary, Visualizations and Interpretation at desktop and 390 CSS px; Borda has no Lab. The existing mixed TOPSIS/Borda/VIKOR demo rendered three executions at 1440 and 390 without changing saved scenarios. In a separate loopback preview built from two synthetic DMS results, checked matrix, stacked points, shared distance matrix and comparison carousel (light desktop, dark mobile). The full authenticated demo remained in its normal dark theme. |
| Weights, Weight Sensitivity, Experimental Lab, MCC transversality | N/A — Borda is unweighted and declares none of these capabilities. |

The DMS checks used a temporary environment restored from cached packages.
FastAPI 0.141.1, filelock 4.2.4 and pyasn1 0.6.4 differ from the pinned
versions. The cache also lacked the newer google-auth dependency required
by an unrelated package. The focused tests passed with this environment. Post-review: 48 DMS cases (Borda oracle and VIKOR), 14 dashboard cases; verified that a valid empty finding list remains empty.
No Docker, shared data, deployment or publication was used.
