# CLOSE.02 — GIS evaluation modes in DSS

## Behavior

Each GIS criterion stores `gisEvaluationMode` on its stable draft criterion ID. Missing mode values in legacy drafts normalize to `objective`, preserving their former behavior. Manual criteria keep their existing controls. The global expression-domain choice is unchanged; when GIS criteria mix Objective values and Expert evaluation, the UI explains that a shared domain applies to both and keeps per-criterion assignment available.

Objective values are shown from the authenticated DSS `GET /api/auth/gis/drafts/:id/objective-values` endpoint. The endpoint resolves the draft's selected alternatives and criterion sources against their referenced publications on the server. It returns physical reference values, units, availability and eligibility; it does not use browser-supplied measurements. Traditional objective publications and exact solar `cellSources` are handled through the existing GIS publication validators. Issue creation resolves the publications again and applies the existing model, domain, unit and eligibility checks. Only TOPSIS with the alternative-criteria matrix can automatically evaluate these cells.

Expert evaluation retains the GIS source and physical values as references while writing `evaluationValue: null` and `autoEvaluation: false`. Expert ratings remain separate. Models without objective automation use Expert evaluation in the created Issue; the draft's saved choice remains available if the user later switches to a supported model.

## Selection and hierarchy

Removing a GIS-backed alternative or criterion from the DSS wizard reconciles only that removed source out of the draft's GIS selection. Other wizard edits, including modes and expression domains, do not invalidate the geographic selection. Generated-selection freshness uses a canonical fingerprint of the selected geometry and criterion references, with a legacy version fallback for old drafts.

Append and replace retain stable criterion IDs, selected modes, manual children and other compatible wizard values. Replace refreshes publication references to the selected set. GIS criteria that become parents remain linked to their persisted parent criterion with `referenceOnly: true`; they do not supply automatic evaluation values while they have children. If their final child is removed, the criterion becomes a leaf again with its draft mode and GIS reference intact. Source-backed parent nodes are collected and verified at all hierarchy levels instead of being silently dropped.

No historical Issues or publications are migrated or rewritten. Existing Issues with no `evaluationMode` retain the former evaluation behavior.

## Validation and limits

- Backend focused regressions: 37 tests passed across verified source resolution, expert/reference-only mode handling, hierarchy merging, append/replace scopes, selection reconciliation, multiple publications, and route inventory. The separate MongoMemoryServer draft endpoint regression passed 6 tests, including authorization and rejection of browser-supplied measurements.
- FIX04A integration: 1 targeted HTTP integration test passed against the isolated QA stack. It created a synthetic TOPSIS Issue with objective slope and solar cells, a GIS elevation criterion evaluated by experts on a 0–1 domain, and a manual criterion. It re-read the saved draft mode, checked objective references against the server-verified publications, confirmed expert cells have no automatic evaluation values, and matched TOPSIS scores to an independent calculation. Three GIS alternatives supplied objective cells; the manual alternative remained without a GIS source. Two other tests in the same file were skipped by the focused name filter.
- Frontend ESLint passed on the modified expression-domain, criterion, hook, service, and focused test files. The focused Vitest runs for `ExpressionDomainStep.test.jsx` and the payload mode test did not report test results and were interrupted; the ExpressionDomain test also exhibited this hang with the base component/test in the prior investigation. Neither frontend test is counted as passing. Neither package defines a `typecheck` script.
- Visual verification of the mode selector was not completed. The only authenticated QA browser tab was already on a separate saved draft whose Expression domain step was disabled because it had no experts; that draft was left untouched. The integration test validates the data and evaluation path, but it does not replace a visual review of the selector.

No historical Issue or publication was migrated. The normal GIS/DSS and FIX04A services were already healthy and were not restarted for this change.
