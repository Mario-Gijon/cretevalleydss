# CLOSE.02 — GIS evaluation modes in DSS

## Behavior

Each GIS criterion stores `gisEvaluationMode` on its stable draft criterion ID. Missing mode values in legacy drafts normalize to `objective`, preserving their former behavior. Manual criteria keep their existing controls. The global expression-domain choice is unchanged; when GIS criteria mix Objective values and Expert evaluation, the UI explains that a shared domain applies to both and keeps per-criterion assignment available.

Objective values are shown from the authenticated DSS `GET /api/auth/gis/drafts/:id/objective-values` endpoint. The endpoint resolves the draft's selected alternatives and criterion sources against their referenced publications on the server. It returns physical reference values, units, availability and eligibility; it does not use browser-supplied measurements. Traditional objective publications and exact solar `cellSources` are handled through the existing GIS publication validators. Issue creation resolves the publications again and applies the existing model, domain, unit and eligibility checks. Only TOPSIS with the alternative-criteria matrix can automatically evaluate these cells.

The objective-values response includes the draft version. The UI requests values only after the current draft snapshot is synchronized, aborts an obsolete request when the draft or GIS references change, and hides the response if its version does not match the current draft. Errors and stale versions leave the expert path available without presenting old objective references as current.

Expert evaluation retains the GIS source and physical values as references while writing `evaluationValue: null` and `autoEvaluation: false`. Expert ratings remain separate. Models without objective automation use Expert evaluation in the created Issue; the draft's saved choice remains available if the user later switches to a supported model.

## Selection and hierarchy

Removing a GIS-backed alternative or criterion from the DSS wizard reconciles only that removed source out of the draft's GIS selection. Other wizard edits, including modes and expression domains, do not invalidate the geographic selection. Generated-selection freshness uses a canonical fingerprint of the selected geometry and criterion references, with a legacy version fallback for old drafts.

Append and replace retain stable criterion IDs, selected modes, manual children and other compatible wizard values. Replace refreshes publication references to the selected set. GIS criteria that become parents remain linked to their persisted parent criterion with `referenceOnly: true`; they do not supply automatic evaluation values while they have children. If their final child is removed, the criterion becomes a leaf again with its draft mode and GIS reference intact. Source-backed parent nodes are collected and verified at all hierarchy levels instead of being silently dropped.

No historical Issues or publications are migrated or rewritten. Existing Issues with no `evaluationMode` retain the former evaluation behavior.

Removing an alternative now prunes its matching solar `cellSources` from the editable draft as well as the GIS selection. This only changes draft references; immutable GIS publications are untouched. Append and replace recursively refresh all matching GIS criterion nodes, including a source-backed parent and child with the same stable criterion ID.

Objective compatibility is counted against every GIS-sourced alternative, not only the returned eligible subset. The UI distinguishes compatible, outside-domain, partial, unverified/ineligible, unavailable, and missing GIS values; manually defined alternatives are shown separately. Partial coverage remains visible even when its value is non-numeric. Expert mode shows physical GIS reference values separately from expert ratings and does not compare physical units to a subjective domain.

## Validation and limits

- Backend focused regressions: 42 tests passed across `issueDrafts.test.js`, `issueDraftSolarMerge.test.js`, `issueDraftGeneration.test.js`, and `gisObjectiveSources.test.js`. The isolated HTTP integration test passed for removing one of three solar alternatives (2 references remained), checking objective values, then deliberately reselecting and reimporting the area (3 references were restored). Two unrelated tests in that integration file were skipped by its focused name filter.
- Frontend focused Vitest: 26 tests passed across `expressionDomainStep.test.jsx` and `createIssuePayload.test.js`. Regressions cover pending saves, stale draft versions, full-set compatibility counts including partial/unverified/outside-domain/missing/manual cases, and failed verification. ESLint passed for the changed frontend code and tests. `git diff --check` passed. No package `typecheck` script is defined.
- The prior Vitest stalls came from the focused tests eagerly importing broad decision-plugin and expression-domain registries (including their UI component catalog). The tests now mock those registries and dialog-only imports at the unit boundary; no timeout was increased and no test was disabled.
- Authenticated visual check used a dedicated synthetic draft and accounts in the isolated FIX04A stack. It verified objective values (SARAH3 horizontal: 1,883.36 and 1,878.90 kWh/m²/year; area: 101.03 and 0.01 ha), global and per-criterion domain selection, mixed Objective values / Expert evaluation, reload recovery, and return from GIS. The synthetic expert completed the required weight stage and opened alternative evaluation: both published solar cells were visibly disabled/locked, while the subjective surface cells remained editable and showed the GIS values as references. No ordinary user draft or production Issue was changed.

No historical Issue or publication was migrated. The normal GIS/DSS and FIX04A services were already healthy and were not restarted for this change.
