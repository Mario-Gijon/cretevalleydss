import { Alert, Stack, Typography } from "@mui/material";

import { objectiveMessage } from "./objectiveMessages";

export function ObjectiveVerificationNotice({ verification }) {
  if (!verification || ["idle", "ready"].includes(verification.status)) return null;
  const message = {
    waiting: "Saving the draft before verifying GIS measurements.",
    loading: "Verifying the current draft with DSS…",
    stale: "Verification is out of date. Reload the draft or retry verification.",
    error: "GIS verification is unavailable. Retry after checking the draft connection.",
  }[verification.status];
  return <Alert severity={["error", "stale"].includes(verification.status) ? "warning" : "info"}
    action={["error", "stale"].includes(verification.status)
      ? <button type="button" onClick={verification.retry}>Retry</button> : undefined}>
    {message}
  </Alert>;
}

export function ObjectiveCriterionStatus({ report, alternatives = [], mode }) {
  if (!report) return null;
  const names = new Map(alternatives.map((item) => [item.id, item.name]));
  const describe = (item) => {
    const name = item.alternativeId ? names.get(item.alternativeId) || item.alternativeId : null;
    const reason = typeof item.details?.reason === "string" ? ` (${item.details.reason.replaceAll("_", " ")})` : "";
    const warning = typeof item.details?.warning === "string" ? ` ${item.details.warning.replaceAll("_", " ")}.` : "";
    return `${name ? `${name} · ` : ""}${objectiveMessage(item.code)}${reason}${warning}`;
  };
  const blockers = mode === "objective" ? (report.blockingIssues ?? []) : [];
  const problems = blockers.filter((item) => item.code !== "OBJECTIVE_EXECUTION_NOT_ENABLED");
  const executionDisabled = blockers.some((item) => item.code === "OBJECTIVE_EXECUTION_NOT_ENABLED");
  return <Stack spacing={0.45} sx={{ minWidth: 0 }}>
    <Typography variant="caption" color="text.secondary">
      {report.unit ? `Physical unit · ${report.unit} · ` : ""}
      {mode === "objective"
        ? `${report.eligibleMeasurements ?? 0}/${report.totalAlternatives ?? 0} eligible measurements`
        : `${report.availableMeasurements ?? 0}/${report.totalAlternatives ?? 0} GIS references · Expert ratings are entered separately`}
    </Typography>
    {(report.measurements ?? []).length > 0 && <Stack spacing={0.1}>
      {report.measurements.map((cell) => <Typography key={cell.alternativeId} variant="caption" color="text.secondary">
        {names.get(cell.alternativeId) || cell.alternativeId} · {mode === "objective"
          ? (cell.eligible && Number.isFinite(cell.evaluationValue) ? `Authorized value ${cell.evaluationValue}` : "No eligible value")
          : (Number.isFinite(cell.referenceValue) ? `Reference ${cell.referenceValue}` : "No reference")}
        {report.unit ? ` ${report.unit}` : ""}
      </Typography>)}
    </Stack>}
    {mode === "objective" && report.admittedMode === "objective" &&
      <Typography variant="caption" color="success.main">GIS measurements verified.</Typography>}
    {problems.length > 0 && <Alert severity="warning" sx={{ py: 0 }}>
      {problems.map((item, index) => <Typography key={`${item.code}-${index}`} variant="caption" component="div">{describe(item)}</Typography>)}
    </Alert>}
    {(report.warnings ?? []).map((item, index) => <Alert key={`${item.code}-${index}`} severity="info" sx={{ py: 0 }}>
      {describe(item)}
    </Alert>)}
    {executionDisabled && <Typography variant="caption" color="text.secondary">
      Issue creation is unavailable until objective execution is supported.
    </Typography>}
  </Stack>;
}
