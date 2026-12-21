# DSS-4 Borda evidence

## Calculation and scope

The existing provider averages expert evaluations for each alternative and
criterion, then ranks alternatives within each retained criterion. Benefit
criteria prefer higher values and cost criteria prefer lower values. With n
alternatives, the positions receive n through 1 points. The unweighted sum is
the recorded score. Experts do not submit ranked ballots. Differences in raw
values have no effect on points unless the order changes.

The existing matrix cleaner removes constant columns when any column varies.
When all columns are constant, it retains them all. The provider assigns
positions using two successive array sorts. Equal criterion values therefore
receive distinct positions that can depend on row order. No new rule for
weak rankings is introduced. Equal total points also retain the provider's
recorded ordinal row order without treating it as a preference between equals.

For example, the mixed benefit/cost/benefit matrix
`[[9,4,4],[7,2,7],[4,9,9],[2,6,2]]` gives A/B/C/D totals
`[9,10,7,4]`. For `[[7,5],[7,6],[3,7]]` with benefit/cost, the
observed native totals are `[6,4,2]`. Reordering the first two alternatives
while retaining their identities produces `[5,5,2]` in the new B/A/C order.
The order-dependent result is retained. The strict positional sources do not
settle a policy for equal criterion values.

## Evidence and presentation

New executions carry a versioned `bordaRanking` record in raw output. The
record is checked against the native matrix, directions, points, scores and
order. Strict criterion positions and distinct totals support ranking tones
and a criterion-points chart. Strict criterion positions with equal totals
support the points chart and an explanation of the equality, but no ranking
tones or inferred shared ranks. Equal values on a retained criterion do not
support a points chart or substantive lead. Legacy or inconsistent evidence
falls back to the recorded result without inferred contributions. These
unverified results use neutral styling, with no leading or tied group implied.
Generic ranking claims and relationship views are suppressed when the ranking
cannot be verified.

No historical result is rewritten. The calculation, catalog, issue creation,
scenario compatibility rules and other models remain unchanged. Borda has no
Experimental Lab or sensitivity workflow.

## Checks

Focused isolated tests cover the strict mixed oracle, expert averaging,
order-dependent criterion ties, equal totals, constant columns, one criterion,
legacy and altered evidence, escaping, in-process model and analysis routes,
existing scenario guards, and shared UI and comparison regressions. The
separate [T0 closure](DSS-4-t0-closure.md) records baseline failures.
