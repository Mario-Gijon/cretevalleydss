import { saatyValues } from "./saatyScale";
import CriteriaPairwiseView from "../criteriaPairwise/CriteriaPairwiseView";
import { isCollectiveEvaluationUsable } from "../criteriaPairwise/operations/criteriaPairwise";
import AHPConsistency from "./AHPConsistency";
import SaatyComparisonInput from "./components/SaatyComparisonInput.jsx";

const formatSaaty = (value) => value < 1 ? `1/${Math.round(1 / value)}` : String(Math.round(value));
const comparisonOptions = saatyValues.map((value) => ({ value, label: formatSaaty(value) }));

const AHPView = (props) => (
  <>
    <CriteriaPairwiseView {...props} comparisonOptions={comparisonOptions}
      comparisonInput={SaatyComparisonInput} maximumCriteria={15} />
    {isCollectiveEvaluationUsable(props) && <AHPConsistency collectiveEvaluation={props.collectiveEvaluation} />}
  </>
);

export default AHPView;
