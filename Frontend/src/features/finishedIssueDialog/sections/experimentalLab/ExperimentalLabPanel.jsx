import { Stack } from "@mui/material";
import ResultsChartCard from "../resultsAnalysis/components/ResultsChartCard.jsx";

export default function ExperimentalLabPanel({ children }) {
  return <ResultsChartCard>
    <Stack spacing={2} sx={{ minWidth: 0, width: "100%" }}>{children}</Stack>
  </ResultsChartCard>;
}
