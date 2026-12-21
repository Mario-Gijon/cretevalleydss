import { useEffect, useState } from "react";

export const supportsExperimentalLab = (model) =>
  model?.experimentalLabCapability?.version === 1
  && (model?.experimentalLabCapability?.contract === "topsisNumericWeightsV1"
    || (model?.apiModelKey === "vikor" && model.experimentalLabCapability.contract === "vikorNumericWeightsV1"));

export function useExperimentalLabSelection(model, storedValue) {
  const [enabled, setEnabled] = useState(storedValue === true && supportsExperimentalLab(model));
  useEffect(() => {
    if (!supportsExperimentalLab(model)) setEnabled(false);
  }, [model]);
  return [enabled, setEnabled];
}
