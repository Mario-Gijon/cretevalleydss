# DSS-4 T0 closure

The focused local checks used isolated copies and a temporary Mongo test
instance. No existing issue, scenario, or demo data was accessed or changed.

| Area | Result |
| --- | --- |
| DMS weighting, TOPSIS and VIKOR regressions | 220 passed |
| Backend weighting, creation, Lab lifecycle/grids and scenarios | 189 passed, 1 intermittent failure |
| AHP creator integration rerun | 11 passed |
| Existing frontend graph, creation and sensitivity selection | 82 passed, 18 existing failures |

The backend failure expected one mocked AHP execution request and observed
two. The isolated suite passed on repetition. The request occurs within a
transaction callback, which may be retried, but the cause of this occurrence
was not established. No retry behavior was changed.

The frontend failures reproduce on the unchanged baseline. Thirteen graph
checks match multiple accessible labels, two visualization checks expect a
missing MAP button, two creation checks omit an existing payload field, and
one sensitivity check expects visible text now supplied as an accessible
label. These remain outside the Borda change.

The TOPSIS near-tie analysis test was updated to check the current wording
and distinct underlying scores while retaining the official shared-rank
assertion. TOPSIS calculation and analysis were unchanged.
