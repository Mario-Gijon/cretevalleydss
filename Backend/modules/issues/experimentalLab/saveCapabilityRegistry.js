// Only these server-owned registrations can authorize a signed Lab save.
export const SAVE_CAPABILITIES = Object.freeze({
  topsis: Object.freeze({ modelKey: "topsis", capability: "topsisNumericWeightsV1", version: 1 }),
  edas: Object.freeze({ modelKey: "edas", capability: "edasNumericWeightsV1", version: 1 }),
  aras: Object.freeze({ modelKey: "aras", capability: "arasNumericWeightsV1", version: 1 }),
  marcos: Object.freeze({ modelKey: "marcos", capability: "marcosNumericWeightsV1", version: 1 }),
});
