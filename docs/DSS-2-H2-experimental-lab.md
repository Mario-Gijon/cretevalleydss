# DSS-2 H2 · Experimental Lab

> Historical implementation record. For current UI and reuse conventions, see [Decision Plugins and Finished Issue Analysis](decision-plugins-analysis.md).

## Capability and creation

The model manifest may declare `experimentalLabCapability` as
`{ "version": 1, "contract": "topsisNumericWeightsV1" }`. Only the numeric
TOPSIS definition currently declares it. The mapper validates the declaration
and synchronization updates the catalog. No model name is used to infer support.

Issue creation accepts the boolean `enableExperimentalLab`, defaulting to
false. The server validates it against the selected model and stores the
capability and selection in the issue and creation snapshot. Changing to an
unsupported model clears the wizard selection.

The official stage result and applied execution attempt remain unchanged.
After finalization, an opted-in issue prepares one-dimensional weight changes
outside the lifecycle transaction. The exact base is included. Each changed
weight is distributed proportionally across the remaining base weights.
Unadjustable remainders are rejected. The grid uses 0 to 1 in steps of 0.1,
with at most 120 entries. The lab permits up to 152 entries and 1 MiB BSON
including reservations. The DMS bounds dimensions and work per request.
Measurements on synthetic matrices for 120 variants were 4.0 ms at 8 × 4,
22.7 ms at 40 × 12 and 76.2 ms at 100 × 20. These are local medians of five
warm runs and exclude transport and persistence. The verification record
contains the measurement procedure.

## API

Both endpoints require the same access as a finished issue. Hidden issues
and nonparticipants are denied. Only a final, applied official execution is
accepted.

- `GET /api/issues/finished/:id/experimental-lab`
- `POST /api/issues/finished/:id/experimental-lab/run`

Read returns `version`, `base`, `status`, `reason`, `canRun`, `showLab`,
`criterionIds`, `alternativeIds`, `baseHash` and `entries`. Status is
`disabled`, `ready`, `partial` or `unavailable`. Show the lab only when
`showLab` is true. Each entry contains `hash`, weights in `criterionIds`
order, scores and ranks in `alternativeIds` order, ranking as alternative
indices, and `discriminates`. The base token contains `version`,
`stageResultId`, `executionAttemptId`, `modelId` and `snapshotHash`.
The hash identifies a normalized vector in sorted criterion-ID order. The base
entry retains the exact official weights, including any accepted rounding
difference in their sum. Other entries sum to one.

Run accepts exactly `{ "base": <token>, "input": { "criterionId": <id>,
"weight": <number> } }` or `{ "base": <token>, "input": { "weights":
[{ "criterionId": <id>, "weight": <number> }] } }`. A complete vector must
contain every criterion once and sum to one. The server calculates exact
results without interpolation. A stale base returns 409. Invalid input returns
400, exhausted capacity returns 429, and an unavailable calculation returns
503. A concurrent persistent calculation may return 202 with
`{ "status": "pending", "hash": <hash> }`; retry the same request. A ready
response is `{ "status": "ready", "entry": <entry> }`.

Opted-in results use a separate bounded cache with expiring reservations.
Failures leave the official result intact and notify the owner through workflow
notifications. Opted-out issues make no Lab calls or writes during resolution.
An explicit Run remains available and uses a bounded, short-lived process cache.
It creates no scenario. Process caches are lost on restart.

The frozen frontend `experimentalLabClient` exposes only `read` and `run`.
No raw evaluations or client-supplied results are accepted. Formal scenarios
and their existing guards remain unchanged.

## Internal DMS contract

`POST /experimental-lab/topsis` receives the official `numericEvidence`,
`rankingMode` and up to 120 `{hash, weights}` variants in evidence criterion
order. It validates the evidence, normalizes the source matrix once and
recalculates weighting, ideals, distances and ranking for each vector.
The response contains only hashes, scores, ranks, ranking and discrimination.
Transport has no calculation deadline. Dimension, work, payload and concurrent
request limits bound resource use.
