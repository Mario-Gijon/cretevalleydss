# DSS-4 · Lab grids and VIKOR weight experiments

## Scope and storage

New opted-in TOPSIS and numeric VIKOR executions prepare one-dimensional grids
after the official result is applied. Lab OFF does no grid work. The separate
IssueLabSliderGrid collection is keyed by the official attempt, snapshot token,
model, ranking mode and internal cache version. It does not change the official
snapshot hash, execution, or scenario signature. Issue deletion removes its grids
with the same optional session as the existing Lab data.

Each curve has 101 points at 0.01 intervals. TOPSIS prepares one curve per
redistributable criterion. VIKOR also prepares a strategy curve. Its strategy
curve keeps the official weights fixed, and each criterion curve keeps the
official v fixed while recalculating S, R and Q from the frozen matrix.
There is no Cartesian grid or interpolation. A changed vector and v together
use a matching stored point only if the entire vector and v match; otherwise
the server confirms the exact input independently. Stored points never grant
permission to save.

Limits are 64 alternatives, 8 criteria, 909 total points, 4 MiB per BSON
document, 8 seconds per native request and 20 seconds for preparation. The
alternative × criterion × point work limits are 2,000,000 for TOPSIS and
500,000 for VIKOR. A failed or oversized preparation leaves the official result
intact and records an unavailable grid where storage is available. The UI
retains a labeled previous result until an exact confirmation arrives. Older
executions without a stored grid use the existing bounded on-demand path and
identify it as such. Explicit VIKOR Lab OFF hides the Lab for the new capability.
Older VIKOR issues without that capability retain their v-only workflow.

## VIKOR inputs and saves

One criterion redistributes the remaining weights proportionally when that is
defined. Full vector editing leaves the other fields unchanged and requires
finite weights in [0, 1] summing to one within the numerical validation
tolerance. Both modes support the strategy coefficient. The selected effective
vector and v are checked server-side. The native solver recomputes all flows
and compromise evidence from the verified official matrix. A VIKOR-specific
version 3 scenario binds the input, snapshot, user and result to a signed
preview. Only the owner can save. Version 2 v-only scenarios and their hashes
remain unchanged. Browser scores and cached grid points cannot authorize a save.

## Local measurements

Independent isolated QA on a 3 × 3, five-expert synthetic input observed
TOPSIS OFF/ON at approximately 138/303 ms and VIKOR OFF/ON at 185/488 ms for
single end-to-end runs. The ON grids took 32 ms for 303 TOPSIS points and
255 ms for 404 VIKOR points. OFF produced no grid document. TOPSIS stored
curve reads took 11.6–13.6 ms in that check. These observations are
workstation-specific and are not performance guarantees. The focused tests
also exercise limits, failures, immutable official evidence and confirmed-only
replay. Existing native solver tests cover exact ties and mixed directions.
