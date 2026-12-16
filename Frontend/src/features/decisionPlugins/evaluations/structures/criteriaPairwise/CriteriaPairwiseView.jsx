import { Alert, Box, Stack, Typography } from "@mui/material";
import PairwiseMatrix from "../../shared/components/PairwiseMatrix.jsx";
import { buildPairwiseMatrixColumns } from "../../shared/operations/buildPairwiseMatrixColumns.js";
import { buildPairwiseMatrixRows } from "../../shared/operations/buildPairwiseMatrixRows.js";
import CriteriaPairwiseCell from "./components/CriteriaPairwiseCell.jsx";
import { getComparison, isCollectiveEvaluationUsable, resolveCriteria, updateComparison } from "./operations/criteriaPairwise";

const CriteriaPairwiseView = ({
  decisionContext, evaluation, setEvaluation, collectiveEvaluation, readOnly,
  comparisonOptions = null, comparisonInput: ComparisonInput = null, maximumCriteria = null,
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
  if (!criteria.length) return <Typography variant="body2">No criteria available.</Typography>;

  const comparisons = evaluation?.comparisons ?? [];
  const usableResult = isCollectiveEvaluationUsable({ decisionContext, collectiveEvaluation });
  const byId = new Map(criteria.map((criterion) => [criterion.id, criterion]));
  const rows = buildPairwiseMatrixRows({ items: criteria, labelField: "criterionLabel" });
  const columns = buildPairwiseMatrixColumns({
    items: criteria, labelField: "criterionLabel", labelHeader: "Criteria",
    renderCell: ({ rowId, columnId, diagonal, tabIndex }) => (
      <CriteriaPairwiseCell row={byId.get(rowId)} column={byId.get(columnId)} diagonal={diagonal}
        value={diagonal ? null : getComparison(comparisons, rowId, columnId)}
        readOnly={readOnly} options={comparisonOptions} ComparisonInput={ComparisonInput} tabIndex={tabIndex}
        onChange={(value) => { if (!readOnly) setEvaluation(updateComparison(evaluation, rowId, columnId, value)); }} />
    ),
  });

  return (
    <Stack spacing={1.2} sx={{ width: "100%", minWidth: 0 }}>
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
      <PairwiseMatrix rows={rows} columns={columns} itemCount={criteria.length} labelField="criterionLabel" />
    </Stack>
  );
};

export default CriteriaPairwiseView;
