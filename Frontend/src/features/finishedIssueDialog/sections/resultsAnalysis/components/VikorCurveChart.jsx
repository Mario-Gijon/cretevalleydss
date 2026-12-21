import SampledSensitivityChart from "./SampledSensitivityChart.jsx";

export default function VikorCurveChart({ valueLabel = "VIKOR index (Q)", valueName = "Q", ...props }) {
  return <SampledSensitivityChart {...props} valueLabel={valueLabel} valueName={valueName} />;
}
