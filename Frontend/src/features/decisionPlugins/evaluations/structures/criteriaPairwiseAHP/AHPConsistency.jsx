import { Alert, Stack, Typography } from "@mui/material";

const AHPConsistency = ({ collectiveEvaluation }) => {
  const diagnostics = Object.entries(collectiveEvaluation?.expertDiagnosticsByExpert ?? {});
  if (!diagnostics.length) return null;

  return (
    <Stack spacing={0.5}>
      {diagnostics.map(([key, diagnostic]) => (
        <Typography key={key} variant="caption" color="text.secondary">
          {diagnostic.expertName ? `${diagnostic.expertName} · ` : ""}Consistency ratio · {typeof diagnostic.consistencyRatio === "number" ? diagnostic.consistencyRatio.toFixed(4) : "not applicable"}
        </Typography>
      ))}
      {diagnostics.some(([, item]) => item.consistencyStatus === "review") && (
        <Alert severity="warning">Review the comparisons for consistency before applying these weights.</Alert>
      )}
    </Stack>
  );
};

export const AHPResultDetails = ({ result }) => <AHPConsistency collectiveEvaluation={result?.collectiveEvaluations} />;

export default AHPConsistency;
