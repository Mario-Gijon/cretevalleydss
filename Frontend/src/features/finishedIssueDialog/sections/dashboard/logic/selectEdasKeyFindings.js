import { selectNumericKeyFindings } from "./selectNumericKeyFindings.js";
export const selectEdasKeyFindings = (payload, execution) => selectNumericKeyFindings(payload, execution, "edas");
