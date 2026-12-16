import { buildPairwiseMatrixColumns } from "../../../shared/operations/buildPairwiseMatrixColumns.js";

export const buildColumns = ({ alternatives, renderCell }) => buildPairwiseMatrixColumns({
  items: alternatives,
  labelField: "alternativeLabel",
  labelHeader: "Alternatives",
  renderCell: ({ rowId, columnId, value, diagonal }) => renderCell({
    rowAlternativeId: rowId,
    columnAlternativeId: columnId,
    value,
    diagonal,
  }),
});
