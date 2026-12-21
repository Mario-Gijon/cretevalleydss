import { readNumericSensitivity } from "./numericSensitivity.service.js";
export const readEdasSensitivity = (issueId, query, signal) => readNumericSensitivity("edas", issueId, query, signal);
