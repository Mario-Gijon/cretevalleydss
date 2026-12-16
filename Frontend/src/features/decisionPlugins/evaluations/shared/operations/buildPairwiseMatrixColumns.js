import {
  ALTERNATIVE_PAIRWISE_LABEL_COLUMN_MIN_WIDTH,
  EVALUATION_MATRIX_VALUE_COLUMN_MIN_WIDTH,
} from "../evaluationMatrixSizing.js";

export const buildPairwiseMatrixColumns = ({ items, labelField, labelHeader, renderCell }) => [
  {
    field: labelField,
    headerName: labelHeader,
    minWidth: ALTERNATIVE_PAIRWISE_LABEL_COLUMN_MIN_WIDTH,
    flex: 1,
    sortable: false,
  },
  ...items.map((column) => ({
    field: column.id,
    headerName: column.name,
    minWidth: EVALUATION_MATRIX_VALUE_COLUMN_MIN_WIDTH,
    flex: 1,
    sortable: false,
    renderCell: (params) => {
      const rowId = params.row.id;
      const columnId = column.id;
      const diagonal = rowId === columnId;
      return renderCell({ rowId, columnId, diagonal, tabIndex: params.tabIndex,
        value: diagonal ? undefined : params.row[columnId] });
    },
  })),
];
