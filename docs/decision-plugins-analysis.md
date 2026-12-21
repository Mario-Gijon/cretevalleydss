# Decision Plugins and Finished Issue Analysis

This is the contribution guide for a model's Finished Issue presentation. It
describes the conventions agreed in DSS-2 and uses **numeric TOPSIS** as the
reference implementation, not as the required feature set for every model.
See the [Finished Issue contract](finished-issue-contract.md) for payload and
selection details. The H2–H4 DSS-2 records retain historical evidence; use
this guide for current UI conventions where those records describe an older UI.

## From model evidence to the screen

1. **Declare real capabilities.** Start with the DMS
   [model definition](../DecisionModelsService/registry/model_definition.py)
   and the relevant
   [backend](../Backend/modules/decisionPlugins) and
   [frontend](../Frontend/src/features/decisionPlugins) Decision Plugins.
   Keep the evaluation structure, parameters, inputs and model key aligned.
   Do not infer support from the display name or a related model's name.
   Distinguish shared presentation from capability and authorization:
   adding a renderer cannot make a model, experiment or scenario eligible.
2. **Analyze the execution that actually ran.** The
   [DMS loader](../DecisionModelsService/services/results_analysis/model_analysis.py)
   discovers optional `analyze_issue` / `analyze_round` hooks in
   `models/<apiModelKey>/analysis`. Their
   [result contract](../DecisionModelsService/services/results_analysis/contracts.py)
   allows `facts`, `interpretation`, `visualizations` and `sections`, or
   no result. Use stored execution inputs, outputs, stage/phase and stable
   identifiers. The
   [backend analysis pipeline](../Backend/modules/issues/resultsAnalysis/finishedIssueExecutionAnalysis.js)
   projects the selected base or scenario and persists `genericAnalysis` and
   optional model analysis in `stageAnalyses` per execution. Criteria
   weighting can have a different model from alternative evaluation.
3. **Present capabilities independently.** In
   [Results Analysis](../Frontend/src/features/finishedIssueDialog/sections/resultsAnalysis),
   Visualizations and Interpretation use the same execution selection but
   render their own content. Order: **General → Criteria weighting →
   Alternative evaluation**. Share General components only where the
   underlying facts support them. Omit unsupported or empty sections and
   differentiate an unavailable capability from an analysis genuinely pending,
   missing, partial or failed. Do not copy a neighbour's chart or make a
   placeholder to align its height. An interpretation should still work when
   there is no corresponding chart, and vice versa.
4. **Preserve ranking and meaning.** Read standardized ranks, tie rules, score
   direction, classes and available values. Sort by authoritative rank, with a
   stable tie layout that does not change the tie; do not assume higher score
   always means better. A rank-only or categorical result stays that way. No
   made-up scores, zero-fill, rank-to-score conversion or common normalization
   of unlike quantities. Keep original values available to the user. Score bars
   are optional and require a meaningful numeric scale. Display rounding must
   not drive ranking, comparison or validation.

Interpretation is deterministic and traceable to those stored facts. Explain
what happened **for that execution** with reproducible language, including
ties, limits, missing information and weak discrimination when applicable.
Avoid statements of statistical certainty, causation or superiority that the
model does not establish. The card's reading guide is a separate, static piece
of UI: it teaches **how to read** the representation, not what the current
values mean. Keep it even when the data-dependent interpretation is short.

## Visualization and comparison conventions

| Area | Default |
| --- | --- |
| Chart choice | Reuse the [registered renderers](../Frontend/src/components/analyticalGraphs/analyticalGraphRegistry.js) when their data and semantics fit. Add a specific chart only if it answers a distinct decision question and its geometry, axes and encodings have a scientific interpretation. Prefer a readable chart to redundant encodings of the same result. |
| Card anatomy | Title, one concise description with the reading guide, selectors below it, then chart. Use the existing card styles, theme tokens, spacing, typography and English UI copy. Wrap long names and controls rather than compressing or clipping them. |
| Numeric scales | Reuse [ColorScaleInfo](../Frontend/src/components/analyticalGraphs/components/ColorScaleInfo.jsx) for meaningful color gradients. Show min/max, direction and units or relative scale in a simple Info control that works on hover, focus and touch. Never apply a gradient legend to categorical colors. Explain the baseline, normalization and direction only as much as needed to prevent misreading. |
| Values and contrast | Keep tooltips and an accessible path to the data, such as a labelled semantic table or the renderer's [accessible data table](../Frontend/src/components/analyticalGraphs/components/GraphDataTable.jsx). Avoid visible “View Chart Data” and duplicate sample/value blocks as the default. Do not make hover or color the sole way to get a value or recognize a state. Check contrast and focus visibility in both themes. |
| Matrices | Use readable cell sizes; centre data-column headings, left-align row names and wrap long labels. Preserve numerical values, sorting and access by keyboard/touch. Keep any necessary horizontal scroll inside the matrix. Explain what diagonal, zeros and missing cells actually mean for this model. |
| Scale comparison | Share axis/legend limits only when the metric, units, direction, transform and relevant input context really match. Same chart key or a similar title is not proof. For numeric TOPSIS, see [shared scale guards](../Frontend/src/features/finishedIssueDialog/sections/resultsAnalysis/logic/compareVisualizationScales.js) and [relationship detail scale](../Frontend/src/features/finishedIssueDialog/sections/resultsAnalysis/logic/compareRelationshipDetailScale.js). Otherwise keep scales independent and make their scope clear. Preserve meaningful zero/origin and never distort magnitudes using a hidden scale change. |

Use the [shared execution container](../Frontend/src/features/finishedIssueDialog/sections/resultsAnalysis/components/ExecutionAnalysisContainer.jsx)
for **one, two or three** complete analyses, not a row-by-row pairing of charts.
Each retains its identity and own catalog/interpretation and, where rendered,
its own ranking. Keep the usual frame for one/two and use available space for
three. Show discrete vertical dividers and compact sticky execution headers
when columns fit; switch by actual usable width to native scroll-snap showing
one analysis at a time. Full-width tabs use real names and execution colors;
keep click, keyboard and swipe synchronized, avoid focus on offscreen slides
and keep matrix scroll independent. Different content heights must not force
artificial blanks between charts.

The **Executions** tab is where the model name belongs: retain it on the
[responsive execution cards](../Frontend/src/features/finishedIssueDialog/sections/models/components/ExecutionGallery.jsx),
not under the execution name in either Analysis view. Keep full names and
descriptions readable, adjust card count to actual width and leave arrows
and actions outside the card text area; preserve selection and actions. The
internal view key remains `models`.

## Numeric TOPSIS: what not to generalize

- **Calculation and presentation.** The existing `topsis` model uses the
  [native numeric core](../DecisionModelsService/models/topsis/numeric_contract.py),
  its own evidence and [analysis hook](../DecisionModelsService/models/topsis/analysis/__init__.py).
  Preserve versioned ranking/tie rules and the original closeness score C on
  its 0–1 scale. In the reference plot D+ is horizontal (distance to the
  desirable reference) and D− vertical (distance to the undesirable reference);
  the balance line is D+=D− in data coordinates. C=0.5 there only when the
  denominator is nonzero. The collective performance profile uses per-
  criterion direction; Benefit/Cost labels remain meaningful. Alternative
  Relationships (Distance Matrix and Distance Bars) shows distance **between
  final scores**, not similarity of multicriteria profiles. All compatible
  executions use `RelationshipDistanceMatrix` over the reusable
  `AnalyticalMatrixTable` and `MatrixValue`. Use a full square matrix in
  General Analysis: same alternatives in both axes, zero self-distances and
  matching reciprocal entries only for verified symmetric pairs. Missing or
  conflicting pairs stay unavailable. Use at most three visible decimals.
  The adapter supplies the verified distance values and units, not presentation;
  TOPSIS may use its Detail/Full scale, others keep verified execution-relative
  distances when absolute units are not supported. Share scales only when
  comparable. The generic table accepts distinct rows and columns for rectangular
  heatmaps and does not infer a diagonal or reciprocal values.
  Expert–Collective Relationships is also shared in General Analysis: its Map
  and Distances use validated projection capabilities, not this matrix.
  The separate closeness
  bar is omitted from Analysis because the ranking already reports it.
- **Weight Sensitivity is read-only.** Place it at the end of Alternative
  evaluation for the eligible official base. Use the criterion selector and
  one solid marker-free curve per alternative, even when a sample has focus.
  Reuse `SampledSensitivityChart` for responsive height, theme, legend and
  exact-sample tooltips (pointer and keyboard). Leave gaps for undefined
  samples. Keep each model’s actual units and range. In this pilot the
  sampled weight varies from 0 to 1 in steps of 0.1, with the exact base also
  available; other weights retain their relative proportions where
  redistribution is valid. Connecting segments guide the eye: do not claim
  exact intermediate values or crossing points. The existing sensitivity
  endpoint resolves the selected criterion, reuses available Lab results and
  uses transient computation when Lab is off. This view does not save an
  execution or mutate the official result. Omit it without a compatible
  contract and evidence; do not supply a generic fallback estimate.
- **Experimental Lab is separate and opt-in.** Numeric TOPSIS declares
  `topsisNumericWeightsV1`. The [backend service](../Backend/modules/issues/experimentalLab/experimentalLabService.js)
  checks the capability, access and official base; preparation after applying
  the official result is bounded and does not change it. The purple
  [Lab](../Frontend/src/features/finishedIssueDialog/sections/experimentalLab/ExperimentalLabSection.jsx)
  uses DSS theme tokens and distinguishes experimental from official results.
  Valid one-criterion or full-vector edits preview automatically, reusing
  cached samples where available and calculating exact off-grid results
  through the server. Keep debounce, stale-response rejection, invalid-vector
  and pending states, rank/score semantics and reduced-motion behaviour.
  Preview, reset and autosampling do not create an execution. Only explicit
  **Save scenario**, with the required permission and valid current result,
  creates one. Keep tokens and hashes internal. Do not relax v2 scenario
  guards, touch other TOPSIS variants or treat Lab support as mandatory.


## Deterministic Interpretation reports

Interpretation is a self-contained plain-language report about the selected execution, not a model manual or a guide to reading its graphs. Use only the model's frozen input, validated outputs and attributable evidence. Keep General → Criteria weighting → Alternative evaluation; do not manufacture a separate weighting stage when no weighting model was executed. Reuse the frontend Markdown renderer (standard headings, paragraphs, emphasis and short lists/tables only when useful). Escape data at the Markdown text boundary, including autolinks, and never emit raw HTML, template tags or React-specific content.

Keep evidence extraction, editorial selection and Markdown rendering separate. Select useful contrasts and bounded examples rather than enumerating all alternatives, criteria or experts. Keep a tie together, distinguish exact scores from ranking ties and label missing evidence. Editorial caps limit reading effort, not statistical significance. Do not equate rank, score difference, mathematical confidence or a recommendation outside the recorded inputs.

For prose, let General establish the outcome once, then use Alternative evaluation for the trade-off, reference positions and sensitivity when the execution supports them. Connect paragraphs rather than repeating the ranking or stacking generic cautions. Display only useful figures, normally to four decimal places; show more only when rounding would make a real difference look like a tie. Never round the underlying facts. Skip an empty narrative section rather than filling it with boilerplate.

Numeric TOPSIS compares the leading alternative with a real competitor using like-for-like criterion values and their benefit/cost direction; when possible, show a representative advantage of each side. Describe the effective weight shares and their provenance when recorded. Explain both ideal distances before interpreting relative closeness. Largest squared-distance components explain parts of a distance, not ranking causality. Expert extrema compare the same criterion, alternative, execution and numeric domain; centring in a stored two-dimensional expert view cannot establish influence, consensus or proximity to a TOPSIS ideal. Omit unsupported claims rather than borrowing semantics from TOPSIS for another model.

The official TOPSIS report may include verified, already-stored one-criterion samples for the same attempt, using exact vectors with proportional redistribution of the remaining weights. Report missing/partial coverage and changes among sampled results; do not claim a precise crossover or stability between samples. No experiment or model execution is requested by opening Interpretation. A saved scenario retains its own rank, preferences and evidence; it does not inherit the official base's samples. Existing reports use the normal explicit **Reload analysis** action to regenerate Markdown from saved evidence without recomputing the decision.

For each model, test deterministic text, exact/tolerance ties, absent/partial data, hostile labels, genuine stage presence, independent executions, readable desktop/mobile presentation and applicable evidence limits. Use heterogenous fixtures to verify that formatting does not impose scientific assumptions on other plugins.

## Summary: Key Findings

Summary's Final Result already states the ranking. Numeric TOPSIS adds exactly
three one-sentence Key Findings drawn from the same structured evidence as
Interpretation. The plugin selects distinct trade-offs, reference contrasts,
ties, exact sampled changes or comparable expert differences when supported.
With sparse evidence, use verified facts or limits on interpretation, never
pad with issue counts, promote a unique winner in a tie, or infer stability
outside the observed tests.

The TOPSIS plugin stores plain-text `kind`, `title` and `text` cards in the
selected execution's cached alternative-evaluation analysis
(`facts.keyFindings`). Summary matches the model, execution and phase, renders
the existing cards without parsing Markdown or requesting new calculations,
and shows conservative reading limits for older snapshots. **Reload analysis**
can explicitly refresh those snapshots from stored evidence. Other models
retain their existing Summary behavior; sharing the card UI does not imply
sharing model-specific findings.

## Acceptance checklist for the next model

- [ ] **Scientific contract.** Record inputs, formula or reference examples,
  units, direction, scale, tie and degenerate cases. Validate against known
  outputs; include missing, tied, zero-range and non-finite inputs as
  applicable. Trace each plot, fact and interpretation to stored evidence.
  Check that rank-only and categorical outputs do not gain implied scores.
- [ ] **Capabilities and states.** Verify the declared model/stage and
  evidence gates, order and absence of unjustified sections. Test pending,
  partial, historical/missing evidence, incompatible models and error states
  separately from “not supported”. Exercise Lab off/on only where supported;
  verify default-off, stale inputs, invalid weights, exact preview and
  explicit save without mutating official data.
- [ ] **Comparison.** Cover single, two and three executions with fixtures
  of differing models, chart lists, scales, heights and absent stages (see
  [comparison fixtures](../Frontend/tests/features/finishedIssueDialog/sections/resultsAnalysis/ExecutionAnalysisContainer.test.jsx)).
  Assert no manufactured chart slots or values, unchanged model scores and
  common scales only for compatible evidence. Fixtures do not authorize a
  previously incompatible real v2 scenario.
- [ ] **Visual and accessible.** Check desktop, tablet/intermediate width and
  390 px, light/dark, long names and dense matrices. Look for overflow,
  overlaps, clipped text, sticky headers covering navigation and incorrect
  axis/legend reading. Exercise keyboard/focus, touch and swipe, Info and
  tooltips, non-hover access to values, independent matrix scrolling and
  execution card actions.
- [ ] **Focused verification.** Run affected math/contract and
  renderer/layout tests rather than all unrelated suites by default.
  Record synthetic browser evidence, which fixtures versus real executions
  were checked, and any limits or pre-existing failures. For numeric TOPSIS
  examples see [DMS analysis tests](../DecisionModelsService/tests/results_analysis/test_topsis_h3.py)
  and [Lab integration tests](../Backend/tests/issues/experimentalLab/experimentalLab.integration.test.js).
  Use isolated synthetic data, not a production or shared issue.


### Presentation contract for Analysis charts

Use `AnalysisChartHeading` directly or through `ResultsChartCard`: a title,
one short English reading guide, and then the chart with its existing selectors,
axes and necessary legend. Say what the chart represents and how to read it.
Keep formulae, normalization, scale limits and caveats in the same accessible
Info button as the color scale, not a second visible explanation. Preserve
loading, missing-data and error messages as visible states. Add a concise
reading guide for each new chart in the frontend catalog; the quantitative facts
and capabilities remain the plugin’s responsibility. This applies to General,
Criteria weighting and Alternative evaluation, not Interpretation or Lab.

## DSS-4 WS-01 — Shared Weight Sensitivity

TOPSIS, VIKOR and WASPAS use the shared read-only Weight Sensitivity panel in
Alternative evaluation for the eligible official base. The panel owns the
criterion selector, loading, partial, error, retry and stale states, focus and
the chart. Model adapters own eligibility, verified requests and samples,
metric direction, range and explanatory text. Declared capabilities and
supported historical fallback paths remain available. Other model panels keep
their existing implementations.

The chart stays mounted when the criterion changes. Pending requests are
aborted and late responses ignored. Cached samples are scoped to the execution
and verified snapshot token. The marker-free lines connect calculated samples
as a visual guide. Pointer and keyboard tooltips show exact values, and a
visually hidden labelled table exposes the same values. Colors follow stable
alternative identifiers across executions. Undefined samples leave gaps.

- TOPSIS shows relative closeness C, with higher values preferred.
- VIKOR shows Q, with lower values preferred. The official v stays fixed and
  S and R are recalculated for each redistributed weight. The separate strategy
  sensitivity view retains its fixed S/R interpretation. Read-only Analysis
  verifies access, the applied official stage and attempt, model, input domain
  and calculation limits even with Lab off. Lab preview and save authorization
  remain separate. Lab off performs no precomputation or persistence.
- WASPAS retains its recorded lambda and exact scores, including values above
  one where the model scale permits them.

Other weights retain their relative proportions where redistribution is
defined. Opening Analysis does not change stored results, create scenarios or
relax scenario guards. Lab remains opt-in.
