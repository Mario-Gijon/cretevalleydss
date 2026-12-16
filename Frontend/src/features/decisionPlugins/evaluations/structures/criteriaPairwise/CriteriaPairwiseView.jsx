import { Alert, Box, FormControl, MenuItem, Select, Stack, TextField, Typography } from "@mui/material";
import { buildPairs, getComparison, isCollectiveEvaluationUsable, resolveCriteria, updateComparison } from "./operations/criteriaPairwise";

const CriteriaPairwiseView = ({
  decisionContext, evaluation, setEvaluation, collectiveEvaluation, readOnly,
  comparisonOptions = null, formatComparison = String, maximumCriteria = null,
}) => {
  let criteria;
  try {
    criteria = resolveCriteria({ decisionContext });
  } catch (error) {
    return <Alert severity="error">{error.message}</Alert>;
  }
  if (maximumCriteria && criteria.length > maximumCriteria) {
    return <Alert severity="warning">This method supports up to {maximumCriteria} criteria.</Alert>;
  }
  const pairs = buildPairs(criteria);
  const comparisons = evaluation?.comparisons ?? [];
  const usableResult = isCollectiveEvaluationUsable({ decisionContext, collectiveEvaluation });
  const change = (first, second, value) => {
    if (!readOnly) setEvaluation(updateComparison(evaluation, first.id, second.id, value));
  };

  return (
    <Stack spacing={1.25} sx={{ minWidth: 0 }}>
      <Box>
        <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>Criteria comparisons</Typography>
        <Typography variant="caption" color="text.secondary">
          Compare each pair once. The diagonal is 1 and the reverse comparison is its reciprocal.
        </Typography>
      </Box>
      {usableResult && (
        <Stack spacing={0.5} aria-label="Criterion weights">
          {criteria.map(({ id, name }) => (
            <Typography key={id} variant="body2">{name} · {(collectiveEvaluation.weightsByCriterion[id] * 100).toFixed(2)}%</Typography>
          ))}
        </Stack>
      )}
      {!pairs.length && <Typography variant="body2">No comparisons are needed for one criterion.</Typography>}
      {pairs.map(({ first, second }) => {
        const value = getComparison(comparisons, first.id, second.id);
        const selected = comparisonOptions?.find((option) => value !== null && Math.abs(option.value - value) <= 1e-12);
        const label = `${first.name} compared with ${second.name}`;
        return (
          <Stack key={JSON.stringify([first.id, second.id])} direction={{ xs: "column", sm: "row" }}
            spacing={1} alignItems={{ xs: "stretch", sm: "center" }}
            sx={{ p: 1, border: 1, borderColor: "divider", borderRadius: 1.5, minWidth: 0 }}>
            <Box sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>{first.name} / {second.name}</Typography>
              <Typography variant="caption" color="text.secondary">
                {second.name} / {first.name} · {value === null ? "—" : formatComparison(1 / value)}
              </Typography>
            </Box>
            {comparisonOptions ? (
              <FormControl size="small" sx={{ minWidth: 110 }}>
                <Select inputProps={{ "aria-label": label }} displayEmpty disabled={readOnly}
                  value={selected ? String(selected.value) : ""}
                  onChange={(event) => change(first, second, event.target.value === "" ? null : Number(event.target.value))}>
                  <MenuItem value="">Choose</MenuItem>
                  {comparisonOptions.map((option) => (
                    <MenuItem key={option.value} value={String(option.value)}>{option.label}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            ) : (
              <TextField size="small" type="number" label={label} value={value ?? ""}
                disabled={readOnly} inputProps={{ min: 0, step: "any" }}
                onChange={(event) => change(first, second, event.target.value === "" ? null : Number(event.target.value))} />
            )}
          </Stack>
        );
      })}
    </Stack>
  );
};

export default CriteriaPairwiseView;
