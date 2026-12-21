import NumericWeightSensitivity from "./NumericWeightSensitivity.jsx";
import { readEdasSensitivity } from "../../../../../services/edasSensitivity.service.js";
export { validNumericSamples as validEdasSamples } from "./NumericWeightSensitivity.jsx";
const readSensitivity = (_model, issueId, query, signal) => readEdasSensitivity(issueId, query, signal);
export default function EdasWeightSensitivity({ execution }) {
  return <NumericWeightSensitivity execution={execution} model="edas" readSensitivity={readSensitivity} />;
}
