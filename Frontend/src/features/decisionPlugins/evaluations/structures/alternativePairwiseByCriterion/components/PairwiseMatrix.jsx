import SharedPairwiseMatrix from "../../../shared/components/PairwiseMatrix.jsx";
import Cell from "./Cell";
import { buildColumns } from "../operations/buildColumns";
import { buildRows } from "../operations/buildRows";

const PairwiseMatrix = ({ alternatives, evaluation, collectiveEvaluation, expressionDomain, permitEdit, onChange }) => {
  const rows = buildRows({ alternatives, evaluation });
  const columns = buildColumns({
    alternatives,
    renderCell: ({ rowAlternativeId, columnAlternativeId, value, diagonal }) => (
      <Cell value={value}
        collectiveValue={diagonal ? undefined : collectiveEvaluation?.[rowAlternativeId]?.[columnAlternativeId]}
        expressionDomain={expressionDomain} diagonal={diagonal} permitEdit={permitEdit}
        onChange={(nextValue) => onChange({ rowAlternativeId, columnAlternativeId, nextValue })} />
    ),
  });
  return <SharedPairwiseMatrix rows={rows} columns={columns} itemCount={alternatives.length} labelField="alternativeLabel" />;
};

export default PairwiseMatrix;
