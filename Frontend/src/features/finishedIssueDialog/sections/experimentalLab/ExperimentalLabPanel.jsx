import { Stack } from "@mui/material";
import ResultsChartCard from "../resultsAnalysis/components/ResultsChartCard.jsx";

export default function ExperimentalLabPanel({ children, ...heading }) {
  return <ResultsChartCard {...heading}>
    <Stack spacing={2} sx={{ minWidth: 0, width: "100%" }}>{children}</Stack>
  </ResultsChartCard>;
}
