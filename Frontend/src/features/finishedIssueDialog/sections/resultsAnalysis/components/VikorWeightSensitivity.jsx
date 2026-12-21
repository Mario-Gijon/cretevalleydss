import { vikorStrategyClient } from "../../../../../services/experimentalLab.service.js";
import CriterionWeightSamples from "./CriterionWeightSamples.jsx";

const spec = { metricLabel: "VIKOR index (Q)", metricName: "Q", preference: "lower",
  chartLabel: "Calculated VIKOR Q by criterion weight" };
export default function VikorWeightSensitivity(props) {
  return <CriterionWeightSamples {...props} readSamples={vikorStrategyClient.weightSensitivity}
    spec={{ ...spec, recordedField: "q", fixedParameter: { key: "v", value: props.facts.v } }} />;
}
