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

Verified v2 results support shared-rank colors, the triangular relationship
matrix, and a criterion-points heatmap or stacked bars in official rank order.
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
