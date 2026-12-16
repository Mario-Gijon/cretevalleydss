import CriteriaPairwiseView from "../criteriaPairwise/CriteriaPairwiseView";
import { isCollectiveEvaluationUsable } from "../criteriaPairwise/operations/criteriaPairwise";
import AHPConsistency from "./AHPConsistency";

const formatSaaty = (value) => value < 1 ? `1/${Math.round(1 / value)}` : String(Math.round(value));
const values = [...Array.from({ length: 8 }, (_, i) => 1 / (9 - i)),
  ...Array.from({ length: 9 }, (_, i) => i + 1)];
const comparisonOptions = values.map((value) => ({ value, label: formatSaaty(value) }));

const AHPView = (props) => (
  <>
    <CriteriaPairwiseView {...props} comparisonOptions={comparisonOptions}
      formatComparison={formatSaaty} maximumCriteria={15} />
    {isCollectiveEvaluationUsable(props) && <AHPConsistency collectiveEvaluation={props.collectiveEvaluation} />}
  </>
);

export default AHPView;
