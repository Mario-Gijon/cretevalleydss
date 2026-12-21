import { useMemo } from "react";
import { Box } from "@mui/material";
import SampledSensitivityChart from "./SampledSensitivityChart.jsx";

export default function SensitivityChart({ contract, entries, index }) {
  const alternatives = useMemo(() => contract.alternativeIds.map((id, i) => ({
    id, name: contract.alternatives[i],
  })), [contract]);
  const sorted = useMemo(() => [...entries].sort((a, b) => a.weights[index] - b.weights[index]), [entries, index]);
  const samples = useMemo(() => sorted.map((entry) => ({
    weights: [entry.weights[index]], scores: entry.scores,
  })), [sorted, index]);
  return <SampledSensitivityChart alternatives={alternatives} entries={samples} colorIds={contract.colorIds} sampled
    xLabel="Criterion weight" label="Calculated relative closeness by criterion weight"
    valueLabel="Relative closeness (C)" valueName="C">
    <Box sx={{ position: "absolute", width: "1px", height: "1px", overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" }}>
      <Box component="table" aria-label="Exact sample values">
        <thead><tr><th scope="col">Weight</th>{contract.alternatives.map((name, i) => <th scope="col" key={contract.alternativeIds[i]}>{name}</th>)}</tr></thead>
        <tbody>{sorted.map((entry) => <tr key={entry.hash}><th scope="row">{entry.weights[index]}</th>{entry.scores.map((score, i) => <td key={contract.alternativeIds[i]}>{score}</td>)}</tr>)}</tbody>
      </Box>
    </Box>
  </SampledSensitivityChart>;
}
