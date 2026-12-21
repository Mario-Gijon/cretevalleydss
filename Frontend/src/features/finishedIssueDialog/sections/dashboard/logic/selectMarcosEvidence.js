import { selectNumericDecoration } from "./selectNumericDecoration.js";
export const selectMarcosDecoration = (execution, ranking) =>
  execution?.rawOutput?.marcosRanking?.variant === "observed-ai-aai-continuous-v1"
    ? selectNumericDecoration(execution, ranking, "marcos") : null;
