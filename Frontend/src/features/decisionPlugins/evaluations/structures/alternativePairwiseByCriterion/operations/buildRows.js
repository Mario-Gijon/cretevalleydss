import { buildPairwiseMatrixRows } from "../../../shared/operations/buildPairwiseMatrixRows.js";

export const buildRows = ({ alternatives, evaluation }) => buildPairwiseMatrixRows({
  items: alternatives,
  labelField: "alternativeLabel",
  getRowValues: (id) => evaluation[id],
});
