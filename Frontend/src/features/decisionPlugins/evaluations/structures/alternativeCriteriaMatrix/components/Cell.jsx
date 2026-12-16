import { Box, Chip, Stack } from "@mui/material";

import {
  ExpressionDomainEvaluationInput,
  shouldExpressionDomainRenderCollectiveValue,
} from "../../../../../expressionDomains";
import { cellSx } from "../styles/Cell.styles";
import { formatCollectiveValue } from "../operations/formatCollectiveValue";

const Cell = ({
  alternativeName,
  criterionName,
  expressionDomain,
  objective = false,
  value,
  collectiveValue,
  permitEdit,
  gisObjective,
  error,
  onChange,
}) => {
  if (objective) {
    return (
      <Stack direction="row" alignItems="center" spacing={0.75} role="group"
        aria-label={`${alternativeName} — ${criterionName}, verified measurement, read only`}
        sx={cellSx.container}>
        <Box>{typeof value === "number" && Number.isFinite(value) ? String(value) : "—"}</Box>
        <Chip label={`GIS${gisObjective?.unit ? ` · ${gisObjective.unit}` : ""}`}
          title={`${gisObjective?.sourceName || criterionName} · verified measurement · read only`}
          variant="outlined" size="small" sx={cellSx.chip} color="info" />
      </Stack>
    );
  }
  const gisReferenceValue = gisObjective && typeof gisObjective.value === "number" && Number.isFinite(gisObjective.value)
    ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(gisObjective.value)
    : null;
  const hasCollectiveValue = collectiveValue !== undefined;
  const collectivePresentation = hasCollectiveValue
    ? formatCollectiveValue({
        collectiveValue,
        expressionDomain,
      })
    : null;
  const domainRendersCollectiveValue = shouldExpressionDomainRenderCollectiveValue({
    expressionDomain,
    collectiveValue,
    disabled: !permitEdit,
  });

  return (
    <Stack
      direction="row"
      alignItems="center"
      role="group"
      aria-label={`${alternativeName} — ${criterionName}`}
      sx={cellSx.container}
    >
      <Box sx={cellSx.input}>
        <Box
          sx={cellSx.inputBoundary}
          title={error || undefined}
          onMouseDown={(event) => {
            event.stopPropagation();
          }}
          onClick={(event) => {
            event.stopPropagation();
          }}
        >
          <ExpressionDomainEvaluationInput
            expressionDomain={expressionDomain}
            value={value}
            collectiveValue={collectiveValue}
            onChange={(nextValue) => {
              if (permitEdit) {
                onChange(nextValue);
              }
            }}
            disabled={!permitEdit}
            error={Boolean(error)}
            showHelperText={false}
          />
        </Box>
      </Box>
      {collectivePresentation && !domainRendersCollectiveValue ? (
        <Box sx={cellSx.collective}>
          <Chip
            label={collectivePresentation.label}
            title={collectivePresentation.title}
            variant="outlined"
            size="small"
            sx={cellSx.chip}
            color="info"
          />
        </Box>
      ) : null}
      {gisObjective ? (
        <Chip
          label={gisObjective.autoEvaluation ? "GIS" : `GIS · ${gisReferenceValue}${gisObjective.unit ? ` ${gisObjective.unit}` : ""}`}
          title={`${gisObjective.sourceName || criterionName} · ${gisObjective.unit || "sin unidad"} · ${gisObjective.autoEvaluation ? "objetivo verificado, no editable" : "valor GIS de referencia; evaluación editable"}`}
          variant="outlined"
          size="small"
          sx={cellSx.chip}
          color={gisObjective.autoEvaluation ? "primary" : "default"}
        />
      ) : null}
    </Stack>
  );
};

export default Cell;
