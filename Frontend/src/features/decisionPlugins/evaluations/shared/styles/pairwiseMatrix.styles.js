import {
  ALTERNATIVE_PAIRWISE_LABEL_COLUMN_MIN_WIDTH,
  EVALUATION_MATRIX_VALUE_COLUMN_MIN_WIDTH,
} from "../evaluationMatrixSizing.js";
import { buildEvaluationMatrixDataGridSx } from "./evaluationMatrixTable.styles.js";

export const pairwiseMatrixSx = { container: { width: "100%", minWidth: 0 } };

export const buildPairwiseMatrixSx = ({ theme, itemCount, buildSharedStyles = buildEvaluationMatrixDataGridSx }) => ({
  ...buildSharedStyles(theme),
  "& .MuiDataGrid-cell.pairwise-grid-cell, & .MuiDataGrid-cell.diagonal-cell": {
    px: 0,
  },
  minWidth: `min(100%, ${Math.max(
    500,
    itemCount * EVALUATION_MATRIX_VALUE_COLUMN_MIN_WIDTH
      + ALTERNATIVE_PAIRWISE_LABEL_COLUMN_MIN_WIDTH
  )}px)`,
});
