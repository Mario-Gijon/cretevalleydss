import { resolveRequireValue } from "../../shared/resolveRequireValue.js";
import { normalizePayload } from "./operations/normalizePayload.js";

export const createCriteriaPairwiseHandlers = ({ isValidValue } = {}) => ({
  get: async ({ payload, decisionContext }) => normalizePayload({
    payload: payload ?? { comparisons: [] }, decisionContext, requireValue: false, isValidValue,
  }),
  save: async ({ payload, decisionContext, mode }) => normalizePayload({
    payload, decisionContext, requireValue: resolveRequireValue(mode), isValidValue,
  }),
});
