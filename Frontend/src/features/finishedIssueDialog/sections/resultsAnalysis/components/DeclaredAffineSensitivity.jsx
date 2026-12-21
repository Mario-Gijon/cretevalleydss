import { Stack } from "@mui/material";
import { readDeclaredAffine } from "../logic/declaredAffineSensitivity.js";
import ResultsChartCard from "./ResultsChartCard.jsx";
import SampledSensitivityChart from "./SampledSensitivityChart.jsx";

export default function DeclaredAffineSensitivity({ execution }) {
  const spec = readDeclaredAffine(execution);
  if (!spec) return null;
  return <ResultsChartCard component="section" aria-label={spec.title} title={spec.title}
    description={spec.description} info={typeof spec.info === "string" ? { details: spec.info } : null}>
    <Stack spacing={1.5}>
      <SampledSensitivityChart alternatives={spec.alternatives} entries={spec.entries}
        xLabel={spec.parameter.label} label={spec.title} valueLabel={spec.metric.label}
        valueName={spec.metric.name} yMin={spec.metric.min} yMax={spec.metric.max} />
    </Stack>
  </ResultsChartCard>;
}
