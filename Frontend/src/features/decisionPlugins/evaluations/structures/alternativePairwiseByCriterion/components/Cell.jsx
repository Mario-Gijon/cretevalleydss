import {
  ExpressionDomainEvaluationInput,
  shouldExpressionDomainRenderCollectiveValue,
} from "../../../../../expressionDomains";
import PairwiseMatrixCell from "../../../shared/components/PairwiseMatrixCell.jsx";
import { PAIRWISE_MAX_DECIMAL_PLACES } from "../operations/numericPrecision";
import { formatCollectiveValue } from "../operations/formatCollectiveValue";

const Cell = ({ value, collectiveValue, expressionDomain, diagonal, permitEdit, onChange }) => {
  const domainRendersCollectiveValue = shouldExpressionDomainRenderCollectiveValue({
    expressionDomain, collectiveValue, disabled: !permitEdit,
  });
  const collectivePresentation = !diagonal && collectiveValue !== undefined && collectiveValue !== null
    && collectiveValue !== "" && !domainRendersCollectiveValue
    ? formatCollectiveValue({ collectiveValue, expressionDomain }) : null;

  return (
    <PairwiseMatrixCell diagonal={diagonal} collectivePresentation={collectivePresentation}>
      <ExpressionDomainEvaluationInput expressionDomain={expressionDomain} value={value}
        collectiveValue={collectiveValue} disabled={!permitEdit} showHelperText={false}
        maxDecimalPlaces={PAIRWISE_MAX_DECIMAL_PLACES}
        onChange={(nextValue) => { if (permitEdit) onChange(nextValue); }} />
    </PairwiseMatrixCell>
  );
};

export default Cell;
