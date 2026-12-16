import { Stack, Typography } from "@mui/material";

export function ObjectiveCriterionStatus({ report, alternatives = [] }) {
  if (!report) return null;
  const names = new Map(alternatives.map((item) => [item.id, item.name]));
  const measurements = new Map((report.measurements ?? []).map((item) => [item.alternativeId, item]));
  const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 });
  return <Stack spacing={0.2} sx={{ minWidth: 0 }}>
    {report.unit && <Typography variant="caption" color="text.secondary">Unit · {report.unit}</Typography>}
    {alternatives.map((alternative) => {
      const cell = measurements.get(alternative.id);
      const value = cell?.eligible && Number.isFinite(cell.evaluationValue) ? cell.evaluationValue : null;
      return <Typography key={alternative.id} variant="caption" color={value === null ? "warning.main" : "text.secondary"}>
        {names.get(alternative.id) || alternative.name} · {value === null ? "No usable measurement" : `${format.format(value)}${report.unit ? ` ${report.unit}` : ""}`}
      </Typography>;
    })}
    {report.creationAllowed === false && (report.blockingIssues ?? []).some((issue) => !issue.alternativeId) &&
      <Typography variant="caption" color="warning.main">These measurements cannot be compared objectively. Use expert evaluation or review the GIS selection.</Typography>}
  </Stack>;
}
