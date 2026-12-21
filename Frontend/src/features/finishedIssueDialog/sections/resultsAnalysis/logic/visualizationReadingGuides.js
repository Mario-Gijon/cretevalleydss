const guide = (title, text) => Object.freeze({ title, text });

export const MODEL_VISUALIZATION_READING_GUIDES = Object.freeze({
  "individual-preference-distribution": guide(
    "Individual preference distribution",
    "Each row is a criterion, and each colored circle is one expert's preference; the legend identifies the experts. The horizontal position gives its rank, with 1 meaning most important; small side-to-side offsets separate circles with the same rank without changing their value.",
  ),
  "collective-criterion-importance": guide(
    "Collective criterion importance",
    "Each bar shows a criterion's final collective weight as a percentage. A longer bar means the criterion carries more weight into the alternative evaluation; it does not show how many experts ranked it first.",
  ),
  "mcc-adjustment-map": guide(
    "Weight changes by expert and criterion",
    "Rows are experts; columns are criteria. Number and color show the calculated weight change for one expert and criterion: positive means raised, negative means lowered, and zero means unchanged. It does not show a change in the expert's stated preference.",
  ),
  "mcc-adjustment-effort-by-expert": guide(
    "Weight adjustment by expert",
    "Each bar shows the total amount of weight moved across one expert's criteria. Increases and decreases both add to the total; a longer bar means more total change, not greater agreement or a greater initial distance from the collective result.",
  ),
  "mcc-adjustment-effort-by-criterion": guide(
    "Weight adjustment by criterion",
    "Each bar shows the total amount of weight moved for one criterion across experts. Increases and decreases both add to the total, so a longer bar means more weight was changed for that criterion.",
  ),
  "two-tuple-collective-profile": guide(
    "Collective 2-tuple profile",
    "Each row is an alternative and each column is a criterion. The number and color show the collective assessment's position (β) on the ordered linguistic scale; a larger β means a higher label, not necessarily a better result for a cost criterion. Hover to see the label.",
  ),
  "two-tuple-alpha-heatmap": guide(
    "Symbolic translation α",
    "Each cell is one alternative and criterion. Its number is the signed shift (α) from the selected linguistic label: zero sits on the label, while positive or negative values place the assessment above or below it on the ordered scale. Color shows the direction and size of the shift; α is not confidence or uncertainty.",
  ),
  "two-tuple-evaluator-distance": guide(
    "Evaluator distance to collective profile",
    "Each bar represents an evaluator and measures the average gap between their assessments and the collective profile across alternatives and criteria. Shorter bars mean a closer match; zero means the displayed profiles match exactly.",
  ),
  "two-tuple-evaluator-disagreement": guide(
    "Evaluator disagreement by cell",
    "Each row is an alternative and each column is a criterion. The number and color show how far evaluators' assessments vary from the collective value in that cell; larger values mean more disagreement, not greater influence on the final ranking.",
  ),
  "two-tuple-personal-vs-collective-ranking": guide(
    "Personal vs collective ranking",
    "Rows are evaluators and columns are alternatives. Each cell compares the evaluator's rank with the collective rank: zero means the ranks match, positive means the evaluator placed it lower, and negative means higher. Rank 1 is best.",
  ),
  "two-tuple-loeo-rank-impact": guide(
    "LOEO evaluator impact",
    "Each bar shows the total number of rank places that shifted after one evaluator was temporarily left out and the collective ranking was recalculated. A longer bar means a larger change in this simulation, not greater real-world causal importance.",
  ),
  "topsis-ideal-distances": guide(
    "Distance to TOPSIS ideals",
    "Each point is an alternative. The horizontal axis is its distance from the most desirable reference, and the vertical axis is its distance from the least desirable reference. Farther left and higher means closer to the best reference and farther from the worst.",
  ),
  "topsis-collective-performance-profile": guide(
    "Collective performance by criterion",
    "Each row is an alternative and each column is a criterion. Benefit and cost labels show which direction is preferable; color and number give the alternative's relative position within that criterion's observed range. Hover for raw collective evaluations and configured weights. Each criterion is scaled separately, not as an absolute quality score.",
  ),
  "topsis-numeric-ideal-distances": guide(
    "Position relative to TOPSIS reference solutions",
    "Alternatives closer to the upper-left corner are generally more desirable, as they are closer to the best possible solution and farther from the worst.",
  ),
  "topsis-numeric-closeness": guide(
    "Relative closeness (C)",
    "Each bar shows the executed TOPSIS relative closeness C, from 0 to 1. Higher values are closer to the most desirable reference relative to both references. Equal displayed values may hide smaller differences; consult the ranking for technical ties.",
  ),
  "waspas-components": guide(
    "Sum, product and combined score",
    "Each group shows an alternative's weighted sum, weighted product and their combination. Compare the first two bars to see how the two ways of combining criteria differ. The combined bar lies between them at the recorded balance.",
  ),
  "waspas-normalized-profile": guide(
    "Range-normalized profiles",
    "Each cell shows where an alternative falls between the worst and best observed values for that criterion. One marks the less favorable end and two the more favorable end. Each criterion uses its own observed range.",
  ),
  "promethee-vi-criterion-flows": guide(
    "Net preference by criterion",
    "Rows are alternatives and columns are criteria. Positive cells favor an alternative over the others on that criterion, while negative cells favor the others. Each cell includes the reference weight. Compare rows to see which criteria offset one another.",
  ),
  "promethee-vi-pairwise": guide(
    "Reference pairwise preferences",
    "Each row is compared with each column. A larger value means stronger weighted preference for the row over the column. Compare opposite cells to see the two directions of a pair.",
  ),
  "marcos-weighted-contributions": guide(
    "Weighted reference contributions",
    "Each segment shows a criterion's normalized contribution after weighting. Compare the alternatives with the observed ideal and anti-ideal bars to see which criteria account for their differences. The references combine the best and worst observed values and may not be attainable.",
  ),
  "aras-weighted-contributions": guide(
    "Weighted contributions to the ideal",
    "Each segment shows a criterion's normalized contribution after applying its weight. The full bar adds these contributions. Compare each alternative with the observed ideal to see which criteria account for the gap. The ideal combines the best observed values and may be unattainable.",
  ),
  "edas-average-distances": guide(
    "Distance from the average",
    "Rows are alternatives and columns are criteria. Positive values show performance on the favorable side of that criterion's average, including lower costs; negative values show the unfavorable side. Zero is at the average. Colors and values show relative distance, not absolute quality. Compare cells to see where each alternative differs from the group.",
  ),
  "edas-weighted-distances": guide(
    "Weighted distances",
    "Each pair of bars adds the favorable and unfavorable distances after applying the recorded criterion weights. Longer favorable bars mean more distance on the favorable side; shorter unfavorable bars mean less on the unfavorable side. Compare both totals to understand the appraisal, which scales each side separately.",
  ),
  "borda-criterion-points": guide(
    "Points by criterion",
    "Rows are alternatives and columns are retained criteria. More points mean a better position on that criterion. Tied positions share their points. Compare rows to see where options gain or lose points. Raw evaluation gaps do not change points unless the order changes.",
  ),
  "vikor-s-r": guide(
    "Overall and largest shortfalls",
    "Each pair of bars describes one alternative. The overall shortfall adds its weighted gaps across criteria; the largest shortfall shows its biggest weighted gap on any one criterion. Shorter bars are better on each measure. Compare them to see whether a strong overall result also avoids a large individual gap.",
  ),
  "vikor-q": guide(
    "VIKOR index (Q)",
    "Each bar shows an alternative's Q under the recorded balance between overall and largest shortfalls. A shorter bar ranks ahead on this index. The ranking helps identify options to consider together with the compromise conditions; it does not make one option best on every criterion.",
  ),
  "topsis-weight-samples": guide(
    "Sampled weight results",
    "Each point shows one alternative's exact calculated C at a sampled criterion weight. Other weights are redistributed proportionally. Points do not locate exact crossings or establish results between samples.",
  ),
  "topsis-positive-distance-contributions": guide(
    "Criterion contributions to squared distance from the most desirable reference",
    "Each horizontal bar is an alternative; its colored criterion segments add to its squared distance from the most desirable reference. Larger segments show criteria where its profile is farther from that reference. This is a decomposition of squared distance, not an additive effect on relative closeness or ranking.",
  ),
  "topsis-negative-distance-contributions": guide(
    "Criterion contributions to squared distance from the least desirable reference",
    "Each horizontal bar is an alternative; its colored criterion segments add to its squared distance from the least desirable reference. Larger segments show criteria that separate it farther from that reference. This is a decomposition of squared distance, not an additive effect on relative closeness or ranking.",
  ),
  "criterion-weighted-discrimination": guide(
    "Observed discriminating power by criterion",
    "Each bar combines a criterion's assigned weight with how much its collective evaluations vary across alternatives. Longer bars mean more weighted variation in these results; they do not show what would happen if the criterion were removed.",
  ),
  "positive-distance-contributions": guide(
    "Criterion contributions to D+",
    "Each bar is an alternative, and its colored segments show how much each criterion adds to its distance from the most desirable reference. Larger segments add more distance; a shorter total bar means the alternative is closer to that reference.",
  ),
  "negative-distance-contributions": guide(
    "Criterion contributions to D−",
    "Each bar is an alternative, and its colored segments show how much each criterion adds to its distance from the least desirable reference. Larger segments add more distance; a longer total means the alternative is farther from that least desirable reference.",
  ),
  "collective-beta-heatmap": guide(
    "Collective 2-tuple positions",
    "Each row is an alternative and each column is a criterion. The number and color show the collective assessment's position (β) on that criterion's linguistic scale; a higher position means a higher input label, which may not be more desirable for a cost criterion.",
  ),
  "alpha-heatmap": guide(
    "Symbolic translation α",
    "Each cell is one alternative and criterion. Its number is the signed shift (α) from the TOPSIS collective assessment's selected linguistic label: zero sits on the label, while positive or negative values sit above or below it. Color shows the direction and size of the shift; α is not confidence or uncertainty.",
  ),
  "evaluator-alignment": guide(
    "Evaluator distance to collective profile",
    "Each bar represents an evaluator and measures the weighted gap between their assessment profile and the TOPSIS collective profile. Shorter bars mean closer profiles, and zero means they match; the bar does not measure how influential that evaluator is.",
  ),
  "evaluator-disagreement-heatmap": guide(
    "Evaluator disagreement by cell",
    "Each row is an alternative and each column is a criterion. The number and color show how much evaluator assessments vary around the TOPSIS collective value in that cell; larger values mean more disagreement, not a larger effect on the result.",
  ),
  "loeo-rank-impact": guide(
    "LOEO technical-rank impact",
    "Each bar shows the total number of rank places that shifted after one evaluator was temporarily removed, the remaining weights were adjusted, and TOPSIS was recalculated. A longer bar means a larger simulated change, not real-world causal importance.",
  ),
  "loco-rank-impact": guide(
    "LOCO technical-rank impact",
    "Each bar shows the total number of rank places that shifted after one criterion was temporarily removed, the remaining weights were adjusted, and TOPSIS was recalculated. A longer bar means a larger simulated change, not real-world causal importance.",
  ),
});

export const GENERIC_VISUALIZATION_READING_GUIDES = Object.freeze({
  alternativeRelationships: guide(
    "Alternative relationships",
    "Each cell compares two alternatives' recorded scores relative to the observed score range for this execution. Zero means equal recorded scores; one spans the full observed range. Larger values indicate greater score separation, not a percentage of superiority or preference. Compare phases within this execution; do not compare values across executions or models.",
  ),
  rankingEvolution: guide(
    "Ranking evolution",
    "Each colored line follows one alternative across phases from left to right. The vertical position is its rank: 1 is best, so moving toward a smaller number means it rose in the ranking and a larger number means it fell.",
  ),
  rankingStability: guide(
    "Ranking stability",
    "Each row summarizes one alternative across recorded phases. The arrows show its starting and ending rank; Best and Worst show the smallest and largest rank numbers reached. Rank 1 is best, and total movement adds its rank changes between phases.",
  ),
  rankingAgreement: guide(
    "Ranking similarity between rounds",
    "Each marker compares the rank order in two neighboring rounds. A value near 1 means the order stayed alike, near −1 means it reversed, and near 0 means the ranks have little consistent relationship; the label names the rounds.",
  ),
});

const DYNAMIC_GUIDES = [
  [
    "two-tuple-criterion-weight-sensitivity-",
    guide(
      "Criterion weight sensitivity",
      "Each line follows an alternative's final linguistic position (β) as the selected criterion's importance is varied. The horizontal axis is the tested weight; other weights are redistributed proportionally. Higher β means a higher label, not always more desirable for cost criteria; points are sampled, not exact thresholds.",
    ),
  ],
  [
    "two-tuple-expert-weight-sensitivity-",
    guide(
      "Evaluator weight sensitivity",
      "Each line follows an alternative's final linguistic position (β) as the selected evaluator's importance is varied. The horizontal axis is the tested weight; other weights are redistributed proportionally. Higher β means a higher label, not always more desirable for cost criteria; points are sampled, not exact thresholds.",
    ),
  ],
  [
    "criterion-weight-sensitivity-",
    guide(
      "Criterion weight sensitivity",
      "Each line follows an alternative's TOPSIS closeness as the selected criterion's importance is varied. The horizontal axis is the tested weight and the vertical axis is closeness; higher closeness means nearer the most desirable reference. Other weights are redistributed proportionally, and points are sampled rather than exact thresholds.",
    ),
  ],
  [
    "evaluator-weight-sensitivity-",
    guide(
      "Evaluator weight sensitivity",
      "Each line follows an alternative's TOPSIS closeness as the selected evaluator's importance is varied. The horizontal axis is the tested weight and the vertical axis is closeness; higher closeness means nearer the most desirable reference. Other weights are redistributed proportionally, and points are sampled rather than exact thresholds.",
    ),
  ],
];

const FALLBACK_GUIDE = "Use the chart labels, legend, and tooltips to see what each mark represents and how the displayed values compare.";
const nonEmptyText = (value) => typeof value === "string" && value.trim() ? value.trim() : null;

export const getVisualizationReadingGuide = (visualization) => {
  if (!visualization || typeof visualization !== "object" || Array.isArray(visualization)) {
    return guide("Visualization", FALLBACK_GUIDE);
  }

  const key = nonEmptyText(visualization.key);
  const exactGuide = key ? MODEL_VISUALIZATION_READING_GUIDES[key] : null;
  if (exactGuide) return exactGuide;

  const dynamicGuide = key
    ? DYNAMIC_GUIDES.find(([prefix]) => key.startsWith(prefix) && key.length > prefix.length)?.[1]
    : null;
  if (dynamicGuide) return dynamicGuide;

  const semanticGuide = GENERIC_VISUALIZATION_READING_GUIDES[visualization.type];
  if (semanticGuide) return semanticGuide;

  return guide(
    nonEmptyText(visualization.title) || "Visualization",
    nonEmptyText(visualization.description) || FALLBACK_GUIDE,
  );
};

export default getVisualizationReadingGuide;

// Analysis uses a short visible reading guide, not the underlying calculation notes.
const ANALYSIS_SUMMARIES = Object.freeze({
  "individual-preference-distribution": "Compare how experts rank each criterion. A point farther left marks a higher preference.",
  "collective-criterion-importance": "Compare the collective weights. Longer bars mean a criterion counts more in the evaluation.",
  "mcc-adjustment-map": "See how each expert’s weights changed. Positive cells increased; negative cells decreased.",
  "mcc-adjustment-effort-by-expert": "Compare how much each expert’s weights moved. A longer bar means more total adjustment.",
  "mcc-adjustment-effort-by-criterion": "Compare total adjustments by criterion. A longer bar means more weight shifted.",
  "borda-criterion-points": "Compare points by alternative and criterion. Higher values mean a better position on that criterion.",
  "topsis-collective-performance-profile": "Compare alternatives criterion by criterion. Lighter cells show higher relative values; Benefit and Cost show which direction is preferable.",
  "topsis-numeric-ideal-distances": "Compare alternatives with the best and worst reference profiles. Upper-left points are closer to the best and farther from the worst.",
  "topsis-positive-distance-contributions": "See which criteria account for each alternative’s gap from the best reference. Larger segments add more to that distance.",
  "topsis-negative-distance-contributions": "See which criteria separate each alternative from the worst reference. Larger segments add more to that distance.",
  "edas-average-distances": "Compare alternatives against the average for each criterion. Positive cells are on the favorable side; negative cells are on the unfavorable side.",
  "edas-weighted-distances": "Compare each alternative’s weighted favorable and unfavorable gaps from the average. Look for larger favorable bars and smaller unfavorable bars.",
  "aras-weighted-contributions": "Compare each alternative’s bar with the ideal. Wider segments show criteria that contribute more to its score.",
  "waspas-components": "Compare an alternative’s scores under the sum and product methods. The combined bar shows the result at the chosen balance.",
  "waspas-normalized-profile": "Compare how alternatives perform within each criterion. A value closer to two means a more favorable result for that criterion.",
  "marcos-weighted-contributions": "Compare each alternative with the best and worst reference bars. The colored segments show how much each criterion contributes.",
  "promethee-vi-criterion-flows": "Compare each criterion’s preference for an alternative against the rest. Positive cells favor that option; negative cells favor the others.",
  "promethee-vi-pairwise": "Compare the row alternative against the column alternative. A higher value means stronger preference for the row.",
  "vikor-s-r": "Compare the total shortfall and the largest single shortfall for each option. Shorter bars show smaller gaps.",
  "vikor-q": "Compare alternatives at the recorded balance between overall and largest shortfalls. Shorter bars rank ahead on Q.",
  "two-tuple-alpha-heatmap": "See how far each assessment sits above or below its chosen linguistic label. Zero sits on the label.",
  "alpha-heatmap": "See how far each assessment sits above or below its chosen linguistic label. Zero sits on the label.",
  "collective-beta-heatmap": "Compare the collective positions on each criterion’s linguistic scale. Larger values mean a higher label.",
  rankingEvolution: "Follow each alternative’s rank across phases. Moving toward rank 1 means it improved.",
  rankingStability: "Compare how each alternative’s rank moved over time. Best and Worst show the highest and lowest positions reached.",
  rankingAgreement: "Compare rankings between neighboring rounds. Values nearer one mean the order stayed more alike.",
});

const ANALYSIS_DETAILS = Object.freeze({
  "borda-criterion-points": "Tied positions share their points. Differences in raw evaluations do not change points unless the order changes.",
  "individual-preference-distribution": "Small offsets separate equal ranks without changing the rank value.",
  "collective-criterion-importance": "The bars encode final weights, not the number of experts who ranked each criterion first.",
  "mcc-adjustment-map": "Zero indicates no adjustment. This is a calculated weight change, not a change in the expert’s stated preference.",
  "mcc-adjustment-effort-by-expert": "Movement adds increases and decreases in total. It is not a measure of agreement.",
  "mcc-adjustment-effort-by-criterion": "Both increases and decreases add to the total movement.",
  "topsis-collective-performance-profile": "Each criterion is scaled separately to its observed range. Hover for raw collective evaluations and configured weights.",
  "topsis-numeric-ideal-distances": "The horizontal axis measures distance to the best reference (D+); the vertical axis measures distance to the worst (D−). The dashed line marks equal distances.",
  "topsis-positive-distance-contributions": "The segments add to squared distance to the best reference, not directly to closeness or rank.",
  "topsis-negative-distance-contributions": "The segments add to squared distance to the worst reference, not directly to closeness or rank.",
  "edas-average-distances": "Lower costs count as favorable. Values are relative to the average for their own criterion, not absolute measures of quality.",
  "edas-weighted-distances": "EDAS applies the recorded weights and normalizes each side separately before combining them in the appraisal.",
  "aras-weighted-contributions": "Contributions use normalized weighted values. The observed ideal combines the best observed value per criterion and need not be attainable.",
  "waspas-components": "The recorded balance controls the combination of the weighted sum and weighted product.",
  "waspas-normalized-profile": "The DSS uses its own 1–2 range normalization. Each criterion uses its own observed range.",
  "marcos-weighted-contributions": "These are normalized, weighted contributions. The ideal and anti-ideal combine observed best and worst values, not necessarily attainable alternatives.",
  "promethee-vi-criterion-flows": "The values describe net preference on the criterion, not performance in original units. Hover to see the reference weight.",
  "promethee-vi-pairwise": "Preferences use the recorded reference weights. Opposite cells describe different directions and need not be equal.",
  "vikor-s-r": "S adds weighted disadvantages; R is the largest weighted disadvantage.",
  "vikor-q": "Q combines normalized S and R using the recorded v. A leading Q is distinct from the scientific compromise set.",
  "two-tuple-alpha-heatmap": "The signed shift α describes position on the linguistic scale, not confidence or uncertainty.",
  "alpha-heatmap": "The signed shift α describes position on the linguistic scale, not confidence or uncertainty.",
  "collective-beta-heatmap": "The number is the linguistic position (β), not a direct measure of desirability. Higher input labels can be worse for cost criteria.",
  rankingEvolution: "The axis is ordinal rank, not a difference in score.",
  rankingStability: "Total movement adds the magnitude of rank changes between phases.",
  rankingAgreement: "Values near −1 indicate reversal; values near 0 indicate little consistent rank relationship.",
});

const CHART_READING_BY_TYPE = Object.freeze({
  bar: "Use bar lengths within the same scale to compare the values.",
  line: "Follow each line across the horizontal axis to compare changes.",
  scatter: "Compare point positions using the labels on both axes.",
  heatmap: "Compare cells by row and column using the values and color scale.",
  image: "Use the labels in the figure to compare the displayed results.",
});

export function getAnalysisChartGuide(visualization) {
  const reading = getVisualizationReadingGuide(visualization);
  const summary = ANALYSIS_SUMMARIES[visualization?.key] || ANALYSIS_SUMMARIES[visualization?.type];
  const description = summary || (CHART_READING_BY_TYPE[visualization?.type] || FALLBACK_GUIDE);
  return { description, details: ANALYSIS_DETAILS[visualization?.key] || ANALYSIS_DETAILS[visualization?.type]
    || (reading.text === FALLBACK_GUIDE || reading.text === description ? undefined : reading.text) };
}
