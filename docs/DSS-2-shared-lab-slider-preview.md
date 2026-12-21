# Experimental Lab slider previews

TOPSIS and VIKOR share a preview controller. Each adapter supplies its own
input validation, calculation or authoritative samples, and server response
validation. The controller never accepts a displayed score as a save
credential. The existing scenario routes still verify the exact input and
official snapshot, and retain their existing request IDs and replay behavior.

## Interaction and cache policy

A pointer hold suspends confirmation, even when the pointer pauses. Release
or cancellation resumes confirmation for the current value. Keyboard and
typed changes are coalesced for 250 ms. Old requests are aborted where possible
and their responses are ignored if the input or snapshot changed. Saving is
disabled during a hold or until the current input is confirmed. An unavailable
preview retains the last confirmed ranking with a label. A stale snapshot
blocks cached confirmations until recovery.

TOPSIS requests one read-only native batch for the selected criterion, at
0.01 intervals from 0 to 1. Samples are never interpolated. Off-grid values,
full vectors, failed batches and unsupported dimensions use the ordinary
confirmed preview path. The endpoint authorizes the finished issue and checks
the exact versioned token before looking in its process-local cache. It
permits at most 64 alternatives and 2,000,000 alternative-criterion-sample
cells, subject also to the existing native limits. The cache holds up to
16 entries or 8 MiB for 15 minutes, with at most four pending batches. Requests
for the same key share work. No curve is written to the issue or Lab store.

VIKOR keeps the verified official shortfalls fixed as v varies. It prepares
101 local points and can evaluate an exact off-grid v. It uses the official
rank evidence at the recorded v. For other values it declines to rank when
an active normalization range is zero or too small, or adjacent Q values are
within the conservative floating-point bound. Ties and ambiguous cases go
to the native server. This local result is presentation only. The existing
v-only signed preview is still required to save. No weight experiment is
saved through the VIKOR strategy contract.

The browser keeps up to eight criterion curves and 128 confirmed inputs per
snapshot for up to ten minutes. Curves and confirmations are discarded on
snapshot changes. TOPSIS uses its absolute C scale, VIKOR uses 1 − Q on a
0–1 scale. Exact scores remain available to assistive technology and in
tooltips. Ranking rows retain their IDs and retarget interrupted movement.
Reduced-motion preferences suppress animation.

## Measurements

The in-memory native benchmark can be repeated from the repository root with
`PYTHONPATH=DecisionModelsService python scripts/benchmarks/lab_slider_native.py`.
The table shows median process CPU and elapsed milliseconds over five warm
runs. It compares 12 separate native calculations with one 101-point batch.
It excludes HTTP, database access and rendering.

| Matrix | 12 singles CPU / elapsed | 101-point batch CPU / elapsed |
| --- | ---: | ---: |
| 5 × 5 | 0.475 / 0.477 ms | 0.905 / 0.906 ms |
| 32 × 12 | 3.106 / 3.112 ms | 4.862 / 4.869 ms |
| 64 × 64 | 23.595 / 23.626 ms | 36.064 / 36.138 ms |

Independent browser checks on this workstation used desktop mouse at 1760 px
and touch at 390 px. With 13 moves and a 620 ms hold, both models issued zero
preview POSTs during the drag and one after release. The prior slow desktop
replay issued 11 during and one after. The observed final preview round trips
were 32–118 ms. These are local observations, not latency guarantees.
