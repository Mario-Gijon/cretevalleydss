import { selectNumericKeyFindings } from "./selectNumericKeyFindings.js";
export const selectArasKeyFindings = (payload, execution) => selectNumericKeyFindings(payload, execution, "aras");
